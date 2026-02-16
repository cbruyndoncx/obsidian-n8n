import { App, Modal, Setting } from 'obsidian';

export class ConflictModal extends Modal {
	private workflowId: string;
	private filename: string;
	private onResolve: (choice: 'local' | 'remote') => void;

	constructor(
		app: App,
		workflowId: string,
		filename: string,
		onResolve: (choice: 'local' | 'remote') => void
	) {
		super(app);
		this.workflowId = workflowId;
		this.filename = filename;
		this.onResolve = onResolve;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl('h2', { text: 'Sync Conflict' });
		contentEl.createEl('p', {
			text: `The workflow "${this.filename}" has been modified both locally and remotely.`,
		});
		contentEl.createEl('p', {
			text: 'Choose which version to keep:',
			cls: 'mod-warning',
		});

		new Setting(contentEl)
			.addButton(button => button
				.setButtonText('Keep Local')
				.setWarning()
				.onClick(() => {
					this.onResolve('local');
					this.close();
				}))
			.addButton(button => button
				.setButtonText('Keep Remote')
				.setCta()
				.onClick(() => {
					this.onResolve('remote');
					this.close();
				}));
	}

	onClose() {
		this.contentEl.empty();
	}
}
