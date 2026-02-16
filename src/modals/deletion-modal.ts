import { App, Modal, Setting } from 'obsidian';

export type DeletionChoice = 'confirm' | 'restore';

export class DeletionModal extends Modal {
	private workflowId: string;
	private filename: string;
	private deletionType: 'local' | 'remote';
	private onChoice: (choice: DeletionChoice) => void;

	constructor(
		app: App,
		workflowId: string,
		filename: string,
		deletionType: 'local' | 'remote',
		onChoice: (choice: DeletionChoice) => void
	) {
		super(app);
		this.workflowId = workflowId;
		this.filename = filename;
		this.deletionType = deletionType;
		this.onChoice = onChoice;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();

		const isLocal = this.deletionType === 'local';

		contentEl.createEl('h2', { text: 'Workflow Deleted' });
		contentEl.createEl('p', {
			text: isLocal
				? `The local file "${this.filename}" was deleted. What would you like to do?`
				: `The remote workflow "${this.filename}" was deleted from n8n. What would you like to do?`,
		});

		new Setting(contentEl)
			.addButton(button => button
				.setButtonText(isLocal ? 'Delete from n8n too' : 'Delete local file too')
				.setWarning()
				.onClick(() => {
					this.onChoice('confirm');
					this.close();
				}))
			.addButton(button => button
				.setButtonText(isLocal ? 'Restore local file' : 'Restore in n8n')
				.setCta()
				.onClick(() => {
					this.onChoice('restore');
					this.close();
				}));
	}

	onClose() {
		this.contentEl.empty();
	}
}
