// Jest mock for next/server (server-only Next.js module)
export class NextResponse {
    private _body: any;
    status: number;
    headers: {
        _map: Map<string, string>;
        get: (name: string) => string | null;
        set: (name: string, value: string) => void;
    };

    constructor(body: any, init?: { status?: number; headers?: Record<string, string> }) {
        this._body = typeof body === 'string' && body ? JSON.parse(body) : body;
        this.status = init?.status ?? 200;
        
        const map = new Map<string, string>(Object.entries(init?.headers ?? {}));
        this.headers = {
            _map: map,
            get: (name: string) => map.get(name.toLowerCase()) ?? map.get(name) ?? null,
            set: (name: string, value: string) => {
                map.set(name.toLowerCase(), value);
                map.set(name, value);
            }
        };
    }

    static json(body: any, init?: { status?: number }) {
        return new NextResponse(JSON.stringify(body), init);
    }

    static next() {
        return new NextResponse(null, {
            headers: {
                "x-middleware-next": "1"
            }
        });
    }

    static redirect(url: string | URL, status: number = 307) {
        const target = typeof url === 'string' ? url : url.toString();
        return new NextResponse(null, {
            status,
            headers: {
                "location": target
            }
        });
    }

    async json() {
        return typeof this._body === 'string' ? JSON.parse(this._body) : this._body;
    }
}

export class NextRequest {
    url: string;
    method: string;
    headers: {
        _map: Map<string, string>;
        get: (name: string) => string | null;
        set: (name: string, value: string) => void;
    };
    cookies: {
        _map: Map<string, string>;
        get: (name: string) => { value: string } | undefined;
        set: (name: string, value: string) => void;
        delete: (name: string) => void;
    };
    nextUrl: URL;
    private _body: string;

    constructor(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) {
        this.url = url;
        this.method = init?.method ?? 'GET';
        
        const headerMap = new Map<string, string>(Object.entries(init?.headers ?? {}));
        this.headers = {
            _map: headerMap,
            get: (name: string) => headerMap.get(name.toLowerCase()) ?? headerMap.get(name) ?? null,
            set: (name: string, value: string) => {
                headerMap.set(name.toLowerCase(), value);
                headerMap.set(name, value);
            }
        };

        const cookieMap = new Map<string, string>();
        this.cookies = {
            _map: cookieMap,
            get: (name: string) => {
                const val = cookieMap.get(name);
                return val !== undefined ? { value: val } : undefined;
            },
            set: (name: string, value: string) => {
                cookieMap.set(name, value);
            },
            delete: (name: string) => {
                cookieMap.delete(name);
            }
        };

        this.nextUrl = new URL(url);
        this._body = init?.body ?? '{}';
    }

    async json() {
        return JSON.parse(this._body);
    }

    async text() {
        return this._body;
    }
}
