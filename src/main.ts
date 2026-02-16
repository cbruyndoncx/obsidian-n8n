import { FileSystemAdapter, Notice, Plugin, WorkspaceLeaf } from 'obsidian';
import * as path from 'path';
import axios from 'axios';
import { N8nApiClient, SyncManager } from '@n8n-as-code/sync';

// Force Node.js HTTP adapter — Electron's renderer looks like a browser to axios,
// which makes it use XMLHttpRequest (blocked by CORS from app://obsidian.md)
axios.defaults.adapter = 'http';
import {
	N8nPluginSettings,
	DEFAULT_SETTINGS,
	VIEW_TYPE_WORKFLOW_LIST,
	VIEW_TYPE_CANVAS,
} from './types';
import { N8nSettingTab } from './settings';
import { WorkflowListView } from './views/workflow-list-view';
import { CanvasView } from './views/canvas-view';
import { ConflictModal } from './modals/conflict-modal';
import { DeletionModal } from './modals/deletion-modal';
import { ProxyService } from './services/proxy-service';
import { AiService } from './services/ai-service';

export default class N8nPlugin extends Plugin {
	settings: N8nPluginSettings = DEFAULT_SETTINGS;
	private syncManager: SyncManager | null = null;
	private proxyService: ProxyService | null = null;
	private statusBarEl: HTMLElement | null = null;
	private workflowListView: WorkflowListView | null = null;

	async onload() {
		await this.loadSettings();

		this.addSettingTab(new N8nSettingTab(this.app, this));

		// Workaround: Obsidian's bookmarks plugin crashes on custom ItemViews
		// because it accesses view.file.path without null-checking.
		// Wrap its checkCallback in a try-catch so it returns false instead of throwing.
		this.app.workspace.onLayoutReady(() => {
			const cmd = (this.app as any).commands?.commands?.['bookmarks:bookmark-current-view'];
			if (cmd?.checkCallback) {
				const original = cmd.checkCallback;
				cmd.checkCallback = (checking: boolean) => {
					try {
						return original(checking);
					} catch {
						return false;
					}
				};
			}
		});

		// Status bar
		this.statusBarEl = this.addStatusBarItem();
		this.updateStatusBar('idle');

		// Register views
		this.registerView(VIEW_TYPE_WORKFLOW_LIST, (leaf) => {
			this.workflowListView = new WorkflowListView(leaf, this);
			return this.workflowListView;
		});

		this.registerView(VIEW_TYPE_CANVAS, (leaf) => {
			return new CanvasView(leaf, this);
		});

		// Ribbon icon
		this.addRibbonIcon('workflow', 'n8n Workflows', () => {
			this.activateWorkflowList();
		});

		// Commands
		this.addCommand({
			id: 'open-workflow-list',
			name: 'Open workflow list',
			callback: () => this.activateWorkflowList(),
		});

		this.addCommand({
			id: 'pull-all',
			name: 'Pull all workflows from n8n',
			callback: () => this.pullAll(),
		});

		this.addCommand({
			id: 'push-all',
			name: 'Push all workflows to n8n',
			callback: () => this.pushAll(),
		});

		this.addCommand({
			id: 'start-watch',
			name: 'Start real-time sync',
			callback: () => this.startWatch(),
		});

		this.addCommand({
			id: 'stop-watch',
			name: 'Stop real-time sync',
			callback: () => this.stopWatch(),
		});

		this.addCommand({
			id: 'open-canvas',
			name: 'Open workflow canvas',
			callback: () => this.openCanvasPrompt(),
		});

		this.addCommand({
			id: 'generate-ai-context',
			name: 'Generate AI context files',
			callback: () => this.generateAiContext(),
		});

		// Initialize sync if configured
		if (this.isConfigured()) {
			this.initSyncManager();

			if (this.settings.autoStartWatch) {
				// Delay to let Obsidian finish loading
				setTimeout(() => this.startWatch(), 2000);
			}
		}
	}

	async onunload() {
		if (this.syncManager) {
			await this.syncManager.stopWatch();
			this.syncManager = null;
		}
		if (this.proxyService) {
			this.proxyService.stop();
			this.proxyService = null;
		}
	}

	// --- Settings ---

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		// Re-initialize sync if config changed
		if (this.isConfigured()) {
			this.initSyncManager();
		}
	}

	private isConfigured(): boolean {
		return !!(this.settings.host && this.settings.apiKey && this.settings.projectId);
	}

	// --- Sync Manager ---

	initSyncManager() {
		if (this.syncManager) {
			this.syncManager.stopWatch().catch(() => {});
		}

		const basePath = this.getBasePath();
		const syncDir = path.join(basePath, this.settings.syncFolder);

		const client = new N8nApiClient({
			host: this.settings.host,
			apiKey: this.settings.apiKey,
		});

		this.syncManager = new SyncManager(client, {
			directory: syncDir,
			pollIntervalMs: this.settings.pollIntervalMs,
			syncInactive: this.settings.syncInactive,
			ignoredTags: this.settings.ignoredTags,
			projectId: this.settings.projectId,
			projectName: this.settings.projectName,
			syncMode: this.settings.syncMode,
		});

		// Event listeners
		this.syncManager.on('change', () => {
			this.workflowListView?.refresh();
			this.updateStatusBar('synced');
		});

		this.syncManager.on('conflict', (data: { id: string; filename: string }) => {
			this.showConflictModal(data.id, data.filename);
			this.updateStatusBar('conflict');
		});

		this.syncManager.on('local-deletion', (data: { id: string; filename: string }) => {
			new DeletionModal(this.app, data.id, data.filename, 'local', async (choice) => {
				if (!this.syncManager) return;
				if (choice === 'confirm') {
					await this.syncManager.confirmDeletion(data.id, data.filename);
					new Notice(`Deleted "${data.filename}" from n8n`);
				} else {
					await this.syncManager.restoreLocalFile(data.id, data.filename);
					new Notice(`Restored "${data.filename}" locally`);
				}
				this.workflowListView?.refresh();
			}).open();
		});

		this.syncManager.on('error', (err: string) => {
			console.error('[n8n] Sync error:', err);
			this.updateStatusBar('error');
		});

		this.syncManager.on('connection-lost', () => {
			new Notice('n8n connection lost');
			this.updateStatusBar('disconnected');
		});

		this.syncManager.on('log', (msg: string) => {
			console.log('[n8n]', msg);
		});
	}

	getSyncManager(): SyncManager | null {
		return this.syncManager;
	}

	getProxyService(): ProxyService | null {
		return this.proxyService;
	}

	getBasePath(): string {
		return (this.app.vault.adapter as FileSystemAdapter).getBasePath();
	}

	// --- Commands ---

	private async activateWorkflowList() {
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_WORKFLOW_LIST);
		if (existing.length > 0) {
			this.app.workspace.revealLeaf(existing[0]);
			return;
		}

		const leaf = this.app.workspace.getLeftLeaf(false);
		if (leaf) {
			await leaf.setViewState({ type: VIEW_TYPE_WORKFLOW_LIST, active: true });
			this.app.workspace.revealLeaf(leaf);
		}
	}

	private async pullAll() {
		if (!this.syncManager) {
			new Notice('Sync not initialized — configure settings first');
			return;
		}
		try {
			this.updateStatusBar('pulling');
			await this.syncManager.syncDown();
			new Notice('Pulled all workflows from n8n');
			this.updateStatusBar('synced');
			this.workflowListView?.refresh();
		} catch (e: any) {
			new Notice(`Pull failed: ${e.message}`);
			this.updateStatusBar('error');
		}
	}

	private async pushAll() {
		if (!this.syncManager) {
			new Notice('Sync not initialized — configure settings first');
			return;
		}
		try {
			this.updateStatusBar('pushing');
			await this.syncManager.syncUp();
			new Notice('Pushed all workflows to n8n');
			this.updateStatusBar('synced');
			this.workflowListView?.refresh();
		} catch (e: any) {
			new Notice(`Push failed: ${e.message}`);
			this.updateStatusBar('error');
		}
	}

	private async startWatch() {
		if (!this.syncManager) {
			new Notice('Sync not initialized — configure settings first');
			return;
		}
		try {
			await this.syncManager.startWatch();
			new Notice('Real-time sync started');
			this.updateStatusBar('watching');
		} catch (e: any) {
			new Notice(`Failed to start watch: ${e.message}`);
			this.updateStatusBar('error');
		}
	}

	private async stopWatch() {
		if (!this.syncManager) return;
		try {
			await this.syncManager.stopWatch();
			new Notice('Real-time sync stopped');
			this.updateStatusBar('idle');
		} catch (e: any) {
			new Notice(`Failed to stop watch: ${e.message}`);
		}
	}

	async openCanvas(workflowId: string) {
		if (!this.settings.host) {
			new Notice('Configure n8n host first');
			return;
		}

		// Lazy-init proxy
		if (!this.proxyService) {
			const pluginDir = path.join(
				this.getBasePath(),
				'.obsidian',
				'plugins',
				'obsidian-n8n'
			);
			this.proxyService = new ProxyService(pluginDir);
		}

		try {
			const proxyUrl = await this.proxyService.start(this.settings.host);

			const leaf = this.app.workspace.getLeaf('tab');
			await leaf.setViewState({
				type: VIEW_TYPE_CANVAS,
				active: true,
				state: { workflowId, proxyUrl },
			});
			this.app.workspace.revealLeaf(leaf);

		} catch (e: any) {
			new Notice(`Failed to open canvas: ${e.message}`);
		}
	}

	private async openCanvasPrompt() {
		if (!this.syncManager) {
			new Notice('Sync not initialized — configure settings first');
			return;
		}

		try {
			const statuses = await this.syncManager.getWorkflowsStatus();
			if (statuses.length === 0) {
				new Notice('No workflows found. Pull from n8n first.');
				return;
			}

			// Use a simple FuzzySuggestModal pattern
			const { FuzzySuggestModal } = await import('obsidian');

			class WorkflowPicker extends FuzzySuggestModal<{ id: string; name: string }> {
				plugin: N8nPlugin;
				items: { id: string; name: string }[];

				constructor(plugin: N8nPlugin, items: { id: string; name: string }[]) {
					super(plugin.app);
					this.plugin = plugin;
					this.items = items;
				}

				getItems() {
					return this.items;
				}

				getItemText(item: { id: string; name: string }) {
					return item.name;
				}

				onChooseItem(item: { id: string; name: string }) {
					this.plugin.openCanvas(item.id);
				}
			}

			new WorkflowPicker(
				this,
				statuses.map(s => ({ id: s.id, name: s.name }))
			).open();
		} catch (e: any) {
			new Notice(`Error: ${e.message}`);
		}
	}

	private async generateAiContext() {
		const basePath = this.getBasePath();
		const aiService = new AiService(basePath);
		await aiService.generateContext();
	}

	// --- UI Helpers ---

	showConflictModal(workflowId: string, filename: string) {
		new ConflictModal(this.app, workflowId, filename, async (choice) => {
			if (!this.syncManager) return;
			try {
				await this.syncManager.resolveConflict(workflowId, filename, choice);
				new Notice(`Conflict resolved: kept ${choice} version of "${filename}"`);
				this.workflowListView?.refresh();
				this.updateStatusBar('synced');
			} catch (e: any) {
				new Notice(`Failed to resolve conflict: ${e.message}`);
			}
		}).open();
	}

	private updateStatusBar(state: string) {
		if (!this.statusBarEl) return;

		const labels: Record<string, string> = {
			idle: 'n8n: idle',
			watching: 'n8n: watching',
			synced: 'n8n: synced',
			pulling: 'n8n: pulling...',
			pushing: 'n8n: pushing...',
			conflict: 'n8n: conflict!',
			error: 'n8n: error',
			disconnected: 'n8n: disconnected',
		};

		this.statusBarEl.setText(labels[state] || `n8n: ${state}`);
	}
}
