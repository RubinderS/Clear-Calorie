'use client';

import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Check, Copy, KeyRound} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';

export type McpTokenView = {
  id: string;
  name: string;
  prefix: string;
  /** Formatted on the server, in the user's timezone. */
  created: string;
  lastUsed: string | null;
};

type CreatedToken = {name: string; token: string};

function CopyBlock({label, text}: {label: string; text: string}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (e.g. plain HTTP); the text can still be selected.
    }
  }

  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-start gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg border border-input bg-muted/40 px-3 py-2 font-mono text-xs">
          {text}
        </code>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={copy}
          aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}

/** Tokens that let Claude Code (or any MCP client) read the user's data. */
export function McpAccessCard({tokens}: {tokens: McpTokenView[]}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedToken | null>(null);

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const response = await fetch('/api/api-tokens', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({name: name.trim()}),
    });
    setLoading(false);

    if (response.ok) {
      const data = (await response.json()) as CreatedToken;
      setCreated({name: data.name, token: data.token});
      setName('');
      router.refresh();
    } else {
      const data = await response.json().catch(() => null);
      setError(data?.error && response.status === 409 ? data.error : 'Could not create the token. Try again.');
    }
  }

  async function handleRevoke(token: McpTokenView) {
    if (!window.confirm(`Revoke "${token.name}"? Anything using it loses access.`)) return;
    setError(null);
    const response = await fetch(`/api/api-tokens?id=${encodeURIComponent(token.id)}`, {
      method: 'DELETE',
    });
    if (response.ok || response.status === 404) {
      router.refresh();
    } else {
      setError('Could not revoke the token. Try again.');
    }
  }

  const endpoint =
    typeof window === 'undefined' ? '/api/mcp' : `${window.location.origin}/api/mcp`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Claude Code access (MCP)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Let Claude Code or another MCP client read your logs, plan, weight,
          measurements and reports for analysis. Access is read-only.
        </p>

        {created && (
          <div
            role="status"
            className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3"
          >
            <p className="text-sm font-medium">
              Token &ldquo;{created.name}&rdquo; created. Copy it now: it
              won&apos;t be shown again.
            </p>
            <CopyBlock label="Token" text={created.token} />
            <CopyBlock
              label="Add it to Claude Code"
              text={`claude mcp add --transport http clearcalorie ${endpoint} --header "Authorization: Bearer ${created.token}"`}
            />
            <Button type="button" variant="ghost" size="sm" onClick={() => setCreated(null)}>
              Done
            </Button>
          </div>
        )}

        {tokens.length > 0 && (
          <ul className="divide-y divide-border rounded-xl border border-input">
            {tokens.map((token) => (
              <li key={token.id} className="flex items-center gap-3 px-3 py-2">
                <KeyRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{token.name}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{token.prefix}…</span> · Created{' '}
                    {token.created} ·{' '}
                    {token.lastUsed ? `Last used ${token.lastUsed}` : 'Never used'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleRevoke(token)}
                  aria-label={`Revoke ${token.name}`}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleCreate} className="flex items-end gap-2">
          <div className="flex min-w-0 flex-1 flex-col space-y-2">
            <Label htmlFor="mcpTokenName">Token name</Label>
            <Input
              id="mcpTokenName"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={50}
              placeholder="e.g. Laptop"
              required
            />
          </div>
          <Button type="submit" disabled={loading || !name.trim()} className="h-11">
            {loading ? 'Creating...' : 'Create token'}
          </Button>
        </form>

        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
