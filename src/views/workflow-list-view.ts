import { ItemView, Menu, Notice, WorkspaceLeaf } from 'obsidian';
import { IWorkflowStatus, WorkflowSyncStatus } from '@n8n-as-code/sync';
import { VIEW_TYPE_WORKFLOW_LIST } from '../types';
import type N8nPlugin from '../main';

const STATUS_COLORS: Record<string, string> = {
	[WorkflowSyncStatus.IN_SYNC]: 'var(--color-green)',
	[WorkflowSyncStatus.MODIFIED_LOCALLY]: 'var(--color-yellow)',
	[WorkflowSyncStatus.MODIFIED_REMOTELY]: 'var(--color-blue)',
	[WorkflowSyncStatus.CONFLICT]: 'var(--color-red)',
	[WorkflowSyncStatus.EXIST_ONLY_LOCALLY]: 'var(--color-orange)',
	[WorkflowSyncStatus.EXIST_ONLY_REMOTELY]: 'var(--color-purple)',
	[WorkflowSyncStatus.DELETED_LOCALLY]: 'var(--color-red)',
	[WorkflowSyncStatus.DELETED_REMOTELY]: 'var(--color-red)',
};

const STATUS_LABELS: Record<string, string> = {
	[WorkflowSyncStatus.IN_SYNC]: 'Synced',
	[WorkflowSyncStatus.MODIFIED_LOCALLY]: 'Modified locally',
	[WorkflowSyncStatus.MODIFIED_REMOTELY]: 'Modified remotely',
	[WorkflowSyncStatus.CONFLICT]: 'Conflict',
	[WorkflowSyncStatus.EXIST_ONLY_LOCALLY]: 'Local only',
	[WorkflowSyncStatus.EXIST_ONLY_REMOTELY]: 'Remote only',
	[WorkflowSyncStatus.DELETED_LOCALLY]: 'Deleted locally',
	[WorkflowSyncStatus.DELETED_REMOTELY]: 'Deleted remotely',
};

export class WorkflowListView extends ItemView {
	plugin: N8nPlugin;
	private workflows: IWorkflowStatus[] = [];
	private listEl: HTMLElement | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: N8nPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_WORKFLOW_LIST;
	}

	getDisplayText(): string {
		return 'n8n Workflows';
	}

	getIcon(): string {
		return 'workflow';
	}

	async onOpen() {
		const container = this.containerEl.children[1];
		container.empty();
		container.addClass('n8n-workflow-list');

		// Header
		const header = container.createDiv({ cls: 'n8n-wf-header' });
		header.createEl('h4', { text: 'n8n Workflows' });

		const actions = header.createDiv({ cls: 'n8n-wf-actions' });

		const refreshBtn = actions.createEl('button', {
			cls: 'clickable-icon',
			attr: { 'aria-label': 'Refresh' },
		});
		refreshBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>';
		refreshBtn.addEventListener('click', () => this.refresh());

		this.listEl = container.createDiv({ cls: 'n8n-wf-list' });

		if (!this.plugin.settings.host || !this.plugin.settings.apiKey) {
			this.listEl.createEl('p', {
				text: 'Configure your n8n connection in Settings → n8n Workflow Manager',
				cls: 'n8n-wf-empty',
			});
			return;
		}

		if (!this.plugin.settings.projectId) {
			this.listEl.createEl('p', {
				text: 'Select a project in Settings → n8n Workflow Manager',
				cls: 'n8n-wf-empty',
			});
			return;
		}

		await this.refresh();
	}

	async refresh() {
		if (!this.listEl) return;

		const syncManager = this.plugin.getSyncManager();
		if (!syncManager) {
			this.listEl.empty();
			this.listEl.createEl('p', {
				text: 'Sync not initialized. Check settings.',
				cls: 'n8n-wf-empty',
			});
			return;
		}

		try {
			await syncManager.refreshState();
			this.workflows = await syncManager.getWorkflowsStatus();
			this.renderList();
		} catch (e: any) {
			this.listEl.empty();
			this.listEl.createEl('p', {
				text: `Error: ${e.message}`,
				cls: 'n8n-wf-error',
			});
		}
	}

	private renderList() {
		if (!this.listEl) return;
		this.listEl.empty();

		if (this.workflows.length === 0) {
			this.listEl.createEl('p', {
				text: 'No workflows found. Pull from n8n to get started.',
				cls: 'n8n-wf-empty',
			});
			return;
		}

		// Sort: conflicts first, then modified, then synced
		const priority: Record<string, number> = {
			[WorkflowSyncStatus.CONFLICT]: 0,
			[WorkflowSyncStatus.DELETED_LOCALLY]: 1,
			[WorkflowSyncStatus.DELETED_REMOTELY]: 1,
			[WorkflowSyncStatus.MODIFIED_LOCALLY]: 2,
			[WorkflowSyncStatus.MODIFIED_REMOTELY]: 2,
			[WorkflowSyncStatus.EXIST_ONLY_LOCALLY]: 3,
			[WorkflowSyncStatus.EXIST_ONLY_REMOTELY]: 3,
			[WorkflowSyncStatus.IN_SYNC]: 4,
		};

		const sorted = [...this.workflows].sort((a, b) => {
			const pa = priority[a.status] ?? 5;
			const pb = priority[b.status] ?? 5;
			if (pa !== pb) return pa - pb;
			return a.name.localeCompare(b.name);
		});

		for (const wf of sorted) {
			const item = this.listEl.createDiv({ cls: 'n8n-wf-item' });

			// Status dot
			const dot = item.createSpan({ cls: 'n8n-wf-status-dot' });
			dot.style.backgroundColor = STATUS_COLORS[wf.status] || 'var(--text-muted)';
			dot.setAttribute('aria-label', STATUS_LABELS[wf.status] || wf.status);

			// Workflow name
			const nameEl = item.createSpan({ cls: 'n8n-wf-name', text: wf.name });

			// Active indicator
			if (wf.active) {
				item.createSpan({ cls: 'n8n-wf-active', text: '●' });
			}

			// Context menu
			item.addEventListener('contextmenu', (e) => {
				e.preventDefault();
				this.showContextMenu(e, wf);
			});

			// Click to open JSON
			item.addEventListener('click', () => {
				this.openWorkflowFile(wf);
			});
		}
	}

	private showContextMenu(event: MouseEvent, wf: IWorkflowStatus) {
		const menu = new Menu();

		menu.addItem((item) =>
			item.setTitle('Open JSON')
				.setIcon('file-json')
				.onClick(() => this.openWorkflowFile(wf))
		);

		if (wf.status === WorkflowSyncStatus.MODIFIED_LOCALLY ||
			wf.status === WorkflowSyncStatus.EXIST_ONLY_LOCALLY) {
			menu.addItem((item) =>
				item.setTitle('Push to n8n')
					.setIcon('upload')
					.onClick(() => this.pushWorkflow(wf))
			);
		}

		if (wf.status === WorkflowSyncStatus.MODIFIED_REMOTELY ||
			wf.status === WorkflowSyncStatus.EXIST_ONLY_REMOTELY) {
			menu.addItem((item) =>
				item.setTitle('Pull from n8n')
					.setIcon('download')
					.onClick(() => this.pullWorkflow(wf))
			);
		}

		if (wf.status === WorkflowSyncStatus.CONFLICT) {
			menu.addItem((item) =>
				item.setTitle('Resolve Conflict')
					.setIcon('alert-triangle')
					.onClick(() => this.plugin.showConflictModal(wf.id, wf.filename))
			);
		}

		menu.addItem((item) =>
			item.setTitle('Open in Canvas')
				.setIcon('layout-dashboard')
				.onClick(() => this.plugin.openCanvas(wf.id))
		);

		menu.showAtMouseEvent(event);
	}

	private async openWorkflowFile(wf: IWorkflowStatus) {
		const syncManager = this.plugin.getSyncManager();
		if (!syncManager) return;

		const instanceDir = syncManager.getInstanceDirectory();
		const basePath = this.plugin.getBasePath();
		// Build relative path — normalize to forward slashes (Obsidian always uses /)
		const relativePath = instanceDir
			.replace(basePath, '')
			.replace(/\\/g, '/')
			.replace(/^\//, '');
		const filePath = `${relativePath}/${wf.filename}`;

		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (file) {
			const leaf = this.app.workspace.getLeaf('tab');
			await leaf.openFile(file as any);
		} else {
			new Notice(`File not found: ${filePath}`);
		}
	}

	private async pushWorkflow(wf: IWorkflowStatus) {
		const syncManager = this.plugin.getSyncManager();
		if (!syncManager) return;

		try {
			await syncManager.syncUp();
			new Notice(`Pushed "${wf.name}" to n8n`);
			await this.refresh();
		} catch (e: any) {
			new Notice(`Push failed: ${e.message}`);
		}
	}

	private async pullWorkflow(wf: IWorkflowStatus) {
		const syncManager = this.plugin.getSyncManager();
		if (!syncManager) return;

		try {
			await syncManager.syncDown();
			new Notice(`Pulled "${wf.name}" from n8n`);
			await this.refresh();
		} catch (e: any) {
			new Notice(`Pull failed: ${e.message}`);
		}
	}

	async onClose() {
		// cleanup
	}
}
