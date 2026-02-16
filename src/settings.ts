import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import { N8nApiClient, IProject } from '@n8n-as-code/sync';
import type N8nPlugin from './main';

export class N8nSettingTab extends PluginSettingTab {
	plugin: N8nPlugin;

	constructor(app: App, plugin: N8nPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl('h2', { text: 'n8n Workflow Manager' });

		// --- Connection ---
		containerEl.createEl('h3', { text: 'Connection' });

		new Setting(containerEl)
			.setName('n8n Host URL')
			.setDesc('e.g. http://localhost:5678 or https://your-n8n.example.com')
			.addText(text => text
				.setPlaceholder('http://localhost:5678')
				.setValue(this.plugin.settings.host)
				.onChange(async (value) => {
					this.plugin.settings.host = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('API Key')
			.setDesc('Stored locally in your vault\'s plugin data. Never synced or shared.')
			.addText(text => {
				text.inputEl.type = 'password';
				text.inputEl.style.width = '300px';
				text
					.setPlaceholder('n8n-api-key...')
					.setValue(this.plugin.settings.apiKey)
					.onChange(async (value) => {
						this.plugin.settings.apiKey = value.trim();
						await this.plugin.saveSettings();
					});
			});

		const warningEl = containerEl.createDiv({ cls: 'n8n-settings-warning' });
		warningEl.createEl('p', {
			text: '⚠ The API key is stored in .obsidian/plugins/obsidian-n8n/data.json. Keep this file private.',
			cls: 'mod-warning',
		});

		new Setting(containerEl)
			.setName('Test Connection')
			.setDesc('Verify the host and API key are correct')
			.addButton(button => button
				.setButtonText('Test')
				.setCta()
				.onClick(async () => {
					button.setDisabled(true);
					button.setButtonText('Testing...');
					try {
						const client = new N8nApiClient({
							host: this.plugin.settings.host,
							apiKey: this.plugin.settings.apiKey,
						});
						const ok = await client.testConnection();
						if (ok) {
							const health = await client.getHealth();
							new Notice(`Connected to n8n v${health.version}`);
						} else {
							new Notice('Connection failed — check host and API key');
						}
					} catch (e: any) {
						new Notice(`Connection error: ${e.message}`);
					} finally {
						button.setDisabled(false);
						button.setButtonText('Test');
					}
				}));

		// --- Project ---
		containerEl.createEl('h3', { text: 'Project' });

		const projectSetting = new Setting(containerEl)
			.setName('Project')
			.setDesc('Select which n8n project to sync');

		projectSetting.addDropdown(async (dropdown) => {
			dropdown.addOption('', '— Select project —');

			if (this.plugin.settings.projectId) {
				dropdown.addOption(
					this.plugin.settings.projectId,
					this.plugin.settings.projectName || this.plugin.settings.projectId
				);
				dropdown.setValue(this.plugin.settings.projectId);
			}

			dropdown.onChange(async (value) => {
				const selectedOption = dropdown.selectEl.options[dropdown.selectEl.selectedIndex];
				this.plugin.settings.projectId = value;
				this.plugin.settings.projectName = selectedOption?.text || value;
				await this.plugin.saveSettings();
			});
		});

		projectSetting.addButton(button => button
			.setButtonText('Fetch Projects')
			.onClick(async () => {
				if (!this.plugin.settings.host || !this.plugin.settings.apiKey) {
					new Notice('Configure host and API key first');
					return;
				}
				button.setDisabled(true);
				button.setButtonText('Fetching...');
				try {
					const client = new N8nApiClient({
						host: this.plugin.settings.host,
						apiKey: this.plugin.settings.apiKey,
					});
					const projects: IProject[] = await client.getProjects();

					// Re-render the dropdown with fetched projects
					const dropdownEl = projectSetting.controlEl.querySelector('select');
					if (dropdownEl) {
						// Clear existing options except the first
						while (dropdownEl.options.length > 1) {
							dropdownEl.remove(1);
						}
						for (const project of projects) {
							const option = document.createElement('option');
							option.value = project.id;
							option.text = project.name;
							dropdownEl.appendChild(option);
						}
						if (this.plugin.settings.projectId) {
							(dropdownEl as HTMLSelectElement).value = this.plugin.settings.projectId;
						}
					}

					new Notice(`Found ${projects.length} project(s)`);
				} catch (e: any) {
					new Notice(`Failed to fetch projects: ${e.message}`);
				} finally {
					button.setDisabled(false);
					button.setButtonText('Fetch Projects');
				}
			}));

		// --- Sync ---
		containerEl.createEl('h3', { text: 'Sync' });

		new Setting(containerEl)
			.setName('Sync Folder')
			.setDesc('Vault folder where workflow JSON files are stored')
			.addText(text => text
				.setPlaceholder('n8n-workflows')
				.setValue(this.plugin.settings.syncFolder)
				.onChange(async (value) => {
					this.plugin.settings.syncFolder = value.trim() || 'n8n-workflows';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Sync Mode')
			.setDesc('Auto: push/pull on change. Manual: use commands only.')
			.addDropdown(dropdown => dropdown
				.addOption('auto', 'Auto')
				.addOption('manual', 'Manual')
				.setValue(this.plugin.settings.syncMode)
				.onChange(async (value: string) => {
					this.plugin.settings.syncMode = value as 'auto' | 'manual';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Poll Interval (ms)')
			.setDesc('How often to check for remote changes (minimum 2000)')
			.addText(text => text
				.setPlaceholder('5000')
				.setValue(String(this.plugin.settings.pollIntervalMs))
				.onChange(async (value) => {
					const num = parseInt(value, 10);
					if (!isNaN(num) && num >= 2000) {
						this.plugin.settings.pollIntervalMs = num;
						await this.plugin.saveSettings();
					}
				}));

		new Setting(containerEl)
			.setName('Sync Inactive Workflows')
			.setDesc('Include deactivated workflows in sync')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.syncInactive)
				.onChange(async (value) => {
					this.plugin.settings.syncInactive = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Auto-start Watch')
			.setDesc('Automatically start watching for changes when the plugin loads')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.autoStartWatch)
				.onChange(async (value) => {
					this.plugin.settings.autoStartWatch = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Ignored Tags')
			.setDesc('Comma-separated list of tags to exclude from sync')
			.addText(text => text
				.setPlaceholder('archived, draft')
				.setValue(this.plugin.settings.ignoredTags.join(', '))
				.onChange(async (value) => {
					this.plugin.settings.ignoredTags = value
						.split(',')
						.map(t => t.trim())
						.filter(t => t.length > 0);
					await this.plugin.saveSettings();
				}));
	}
}
