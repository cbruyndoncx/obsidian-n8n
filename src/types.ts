export interface N8nPluginSettings {
	host: string;
	apiKey: string;
	syncFolder: string;
	syncMode: 'auto' | 'manual';
	pollIntervalMs: number;
	syncInactive: boolean;
	ignoredTags: string[];
	projectId: string;
	projectName: string;
	autoStartWatch: boolean;
}

export const DEFAULT_SETTINGS: N8nPluginSettings = {
	host: '',
	apiKey: '',
	syncFolder: 'n8n-workflows',
	syncMode: 'auto',
	pollIntervalMs: 5000,
	syncInactive: false,
	ignoredTags: [],
	projectId: '',
	projectName: '',
	autoStartWatch: false,
};

export const VIEW_TYPE_WORKFLOW_LIST = 'n8n-workflow-list';
export const VIEW_TYPE_CANVAS = 'n8n-canvas';
