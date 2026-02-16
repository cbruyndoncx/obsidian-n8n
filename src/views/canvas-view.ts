import { ItemView, WorkspaceLeaf } from 'obsidian';
import { VIEW_TYPE_CANVAS } from '../types';
import type N8nPlugin from '../main';

export class CanvasView extends ItemView {
	plugin: N8nPlugin;
	private workflowId: string = '';
	private proxyUrl: string = '';

	constructor(leaf: WorkspaceLeaf, plugin: N8nPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_CANVAS;
	}

	getDisplayText(): string {
		return this.workflowId ? `n8n Canvas: ${this.workflowId}` : 'n8n Canvas';
	}

	getIcon(): string {
		return 'layout-dashboard';
	}

	getState() {
		return {
			workflowId: this.workflowId,
			proxyUrl: this.proxyUrl,
		};
	}

	async setState(state: any, result: any) {
		if (state?.workflowId) {
			this.workflowId = state.workflowId;
		}
		if (state?.proxyUrl) {
			this.proxyUrl = state.proxyUrl;
		}
		if (this.workflowId && this.proxyUrl) {
			this.renderIframe();
		}
		await super.setState(state, result);
	}

	async onOpen() {
		// Rendering happens in setState when state arrives
	}

	private renderIframe() {
		const container = this.containerEl.children[1] as HTMLElement;
		container.empty();
		container.addClass('n8n-canvas-container');

		const iframe = document.createElement('iframe');
		iframe.src = `${this.proxyUrl}/workflow/${this.workflowId}`;
		iframe.addClass('n8n-canvas-iframe');
		iframe.setAttribute('sandbox', 'allow-same-origin allow-scripts allow-forms allow-popups allow-modals');
		iframe.setAttribute('allow', 'clipboard-read; clipboard-write');

		container.appendChild(iframe);
	}

	async onClose() {
		// Cleanup handled by plugin
	}
}
