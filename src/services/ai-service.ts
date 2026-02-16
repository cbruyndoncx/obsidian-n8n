import { Notice } from 'obsidian';
import * as fs from 'fs';
import * as path from 'path';

export class AiService {
	private basePath: string;

	constructor(basePath: string) {
		this.basePath = basePath;
	}

	async generateContext(): Promise<void> {
		let skills: any;
		try {
			skills = await import('@n8n-as-code/skills');
		} catch {
			new Notice(
				'@n8n-as-code/skills is not installed. Run: npm install @n8n-as-code/skills in your vault\'s plugin directory.',
			);
			return;
		}

		try {
			new Notice('Generating AI context files...');

			if (typeof skills.generateAgentContext === 'function') {
				await skills.generateAgentContext(this.basePath);
				new Notice('AI context files generated in vault root');
			} else {
				new Notice('Skills package does not export generateAgentContext — update to latest version.');
			}
		} catch (e: any) {
			new Notice(`AI context generation failed: ${e.message}`);
		}
	}
}
