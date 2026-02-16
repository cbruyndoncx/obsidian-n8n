/**
 * Vendored from packages/vscode-extension/src/services/proxy-service.ts
 * Adapted for Obsidian: removed VS Code dependencies, uses file-based cookie storage.
 */
import * as http from 'http';
import httpProxy from 'http-proxy';
import { AddressInfo } from 'net';
import * as fs from 'fs';
import * as path from 'path';

export class ProxyService {
	private server: http.Server | undefined;
	private proxy: httpProxy | undefined;
	private port: number = 0;
	private target: string = '';
	private cookieStorePath: string = '';

	private cookieJar = new Map<string, string>();

	constructor(private dataDir: string) {
		// dataDir = plugin's data directory for cookie persistence
	}

	private log(message: string) {
		console.log(message);
	}

	private getStorageKey(): string {
		return `n8n-cookies-${Buffer.from(this.target).toString('base64')}`;
	}

	private getStablePort(targetUrl: string): number {
		let hash = 0;
		for (let i = 0; i < targetUrl.length; i++) {
			const char = targetUrl.charCodeAt(i);
			hash = ((hash << 5) - hash) + char;
			hash = hash & hash;
		}
		return 10000 + (Math.abs(hash) % 50000);
	}

	private async saveCookies() {
		if (!this.target) return;
		try {
			const filePath = path.join(this.dataDir, `${this.getStorageKey()}.json`);
			const cookies = Array.from(this.cookieJar.entries());
			fs.writeFileSync(filePath, JSON.stringify(cookies), 'utf-8');
		} catch (e: any) {
			this.log(`[Proxy] Error persisting cookies: ${e.message}`);
		}
	}

	private async loadCookies() {
		if (!this.target) return;
		try {
			const filePath = path.join(this.dataDir, `${this.getStorageKey()}.json`);
			if (fs.existsSync(filePath)) {
				const stored = fs.readFileSync(filePath, 'utf-8');
				const cookies: [string, string][] = JSON.parse(stored);
				for (const [key, value] of cookies) {
					this.cookieJar.set(key, value);
				}
				this.log(`[Proxy] Loaded ${this.cookieJar.size} persisted cookies for ${this.target}`);
			}
		} catch (e: any) {
			this.log(`[Proxy] Error loading persisted cookies: ${e.message}`);
		}
	}

	public async start(targetUrl: string): Promise<string> {
		const normalizedTarget = targetUrl.endsWith('/') ? targetUrl.slice(0, -1) : targetUrl;
		const stablePort = this.getStablePort(normalizedTarget);

		if (this.server) {
			if (this.target === normalizedTarget && this.port === stablePort) {
				return `http://localhost:${this.port}`;
			}
			this.stop();
		}

		this.cookieJar.clear();
		this.target = normalizedTarget;
		this.port = stablePort;

		await this.loadCookies();

		this.proxy = httpProxy.createProxyServer({
			target: this.target,
			changeOrigin: true,
			secure: false,
			cookieDomainRewrite: "",
			preserveHeaderKeyCase: true,
			autoRewrite: true,
			xfwd: true,
		});

		this.proxy.on('proxyRes', (proxyRes, _req, _res) => {
			delete proxyRes.headers['x-frame-options'];
			delete proxyRes.headers['content-security-policy'];
			delete proxyRes.headers['content-security-policy-report-only'];

			proxyRes.headers['x-accel-buffering'] = 'no';
			proxyRes.headers['cache-control'] = 'no-cache, no-transform';
			proxyRes.headers['connection'] = 'keep-alive';

			if (proxyRes.headers['location']) {
				const location = proxyRes.headers['location'];
				const newLocation = location.startsWith(this.target)
					? location.replace(this.target, `http://localhost:${this.port}`)
					: location.startsWith('/')
						? `http://localhost:${this.port}${location}`
						: location;
				proxyRes.headers['location'] = newLocation;
			}

			if (proxyRes.headers['set-cookie']) {
				proxyRes.headers['set-cookie'] = proxyRes.headers['set-cookie'].map(cookie => {
					const eqIdx = cookie.indexOf('=');
					const scIdx = cookie.indexOf(';');
					if (eqIdx !== -1) {
						const key = cookie.substring(0, eqIdx).trim();
						const valuePart = cookie.substring(0, scIdx !== -1 ? scIdx : undefined).trim();
						this.cookieJar.set(key, valuePart);
					}
					this.saveCookies();

					return cookie
						.replace(/; Secure/gi, '')
						.replace(/; SameSite=None/gi, '')
						.replace(/; SameSite=Strict/gi, '')
						.replace(/; SameSite=Lax/gi, '')
						.replace(/; Domain=[^;]+/gi, '');
				});
			}

			proxyRes.headers['access-control-allow-origin'] = '*';
			proxyRes.headers['access-control-allow-credentials'] = 'true';
			proxyRes.headers['access-control-allow-methods'] = 'GET, POST, PUT, DELETE, OPTIONS, PATCH';
			proxyRes.headers['access-control-allow-headers'] = '*';
		});

		this.proxy.on('error', (err, _req, res) => {
			this.log(`[Proxy] ERROR: ${err.message}`);
			if ((res as any).writeHead) {
				const response = res as http.ServerResponse;
				if (!response.headersSent) {
					response.writeHead(500, { 'Content-Type': 'text/plain' });
				}
				response.end('Proxy Error: ' + err.message);
			}
		});

		this.server = http.createServer((req, res) => {
			if (req.method === 'OPTIONS') {
				res.writeHead(200, {
					'access-control-allow-origin': '*',
					'access-control-allow-credentials': 'true',
					'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS, PATCH',
					'access-control-allow-headers': '*',
				});
				res.end();
				return;
			}

			if (this.proxy) {
				const clientCookies = req.headers.cookie;
				let finalCookies: string[] = clientCookies ? [clientCookies] : [];

				if (this.cookieJar.size > 0) {
					for (const [key, value] of this.cookieJar) {
						if (!clientCookies || !clientCookies.includes(key + '=')) {
							finalCookies.push(value);
						}
					}
				}

				if (finalCookies.length > 0) {
					req.headers['cookie'] = finalCookies.join('; ');
				}

				const proxyHost = `localhost:${this.port}`;
				const targetIsHttps = this.target.startsWith('https');
				const proto = targetIsHttps ? 'https' : 'http';

				req.headers['host'] = proxyHost;
				req.headers['x-forwarded-host'] = proxyHost;
				req.headers['x-forwarded-proto'] = proto;
				req.headers['x-forwarded-port'] = this.port.toString();
				req.headers['x-forwarded-for'] = req.socket.remoteAddress;
				req.headers['origin'] = targetIsHttps ? this.target : `${proto}://${proxyHost}`;

				if (req.headers['referer']) {
					req.headers['referer'] = req.headers['referer'].replace(
						new RegExp(`^http://localhost:[0-9]+`),
						`${proto}://${proxyHost}`
					);
				}

				this.proxy.web(req, res, { buffer: undefined });
			}
		});

		return new Promise((resolve, reject) => {
			if (!this.server) return reject(new Error('Server not initialized'));

			this.server.listen(this.port, 'localhost', () => {
				const proxyUrl = `http://localhost:${this.port}`;
				this.log(`[Proxy] Started: ${proxyUrl} -> ${this.target}`);
				resolve(proxyUrl);
			});

			this.server.on('error', (err: any) => {
				if (err.code === 'EADDRINUSE') {
					this.log(`[Proxy] Port ${this.port} is in use, falling back to random port...`);
					this.server?.close();
					this.server = http.createServer(this.server?.listeners('request')[0] as any);
					this.server.listen(0, 'localhost', () => {
						const address = this.server?.address() as AddressInfo;
						this.port = address.port;
						const proxyUrl = `http://localhost:${this.port}`;
						this.log(`[Proxy] Server started on fallback port: ${this.port}`);
						resolve(proxyUrl);
					});
				} else {
					reject(err);
				}
			});

			this.server.on('upgrade', (req, socket, head) => {
				if (this.proxy) {
					const proxyHost = `localhost:${this.port}`;
					const targetIsHttps = this.target.startsWith('https');
					const proto = targetIsHttps ? 'https' : 'http';

					req.headers['x-forwarded-host'] = proxyHost;
					req.headers['x-forwarded-proto'] = proto;
					req.headers['origin'] = targetIsHttps ? this.target : `${proto}://${proxyHost}`;

					if (this.cookieJar.size > 0) {
						const clientCookies = req.headers.cookie;
						let finalCookies: string[] = clientCookies ? [clientCookies] : [];
						for (const [key, value] of this.cookieJar) {
							if (!clientCookies || !clientCookies.includes(key + '=')) {
								finalCookies.push(value);
							}
						}
						if (finalCookies.length > 0) {
							req.headers['cookie'] = finalCookies.join('; ');
						}
					}

					this.proxy.ws(req, socket, head);
				}
			});

			this.server.on('error', reject);
		});
	}

	public stop() {
		if (this.server) {
			this.server.close();
			this.server = undefined;
		}
		if (this.proxy) {
			this.proxy.close();
			this.proxy = undefined;
		}
	}

	public getProxyUrl(): string {
		return this.port > 0 ? `http://localhost:${this.port}` : '';
	}
}
