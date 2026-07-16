'use client';

import { useState } from 'react';
import { Key, Copy, ShieldCheck, Plus, Trash2, Check, AlertCircle } from 'lucide-react';
import { generateApiKey, revokeApiKey } from '@/app/actions/api-keys';

type ApiKey = {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  revoked: boolean;
};

export default function ApiKeyManager({ initialKeys }: { initialKeys: ApiKey[] }) {
  const [keys, setKeys] = useState<ApiKey[]>(initialKeys);
  const [isGenerating, setIsGenerating] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [newRawSecret, setNewRawSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsGenerating(true);
    
    try {
      const res = await generateApiKey(newKeyName);
      if (res.error) {
        setError(res.error);
      } else if (res.success && res.rawKey) {
        setNewRawSecret(res.rawKey);
        setNewKeyName('');
        // We do not manually append to `keys` state here because `revalidatePath('/dashboard')`
        // is called on the server, which will refresh the `initialKeys` prop.
        // However, Next.js transitions might take a moment, so let's rely on the server refresh.
      }
    } catch (err) {
      setError('An unexpected error occurred.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const confirm = window.confirm('Are you sure you want to revoke this API key? This action cannot be undone.');
    if (!confirm) return;

    try {
      const res = await revokeApiKey(id);
      if (res.error) {
        alert(res.error);
      }
    } catch (err) {
      alert('Failed to revoke API key.');
    }
  };

  const closeModal = () => {
    setShowModal(false);
    setNewRawSecret(null);
    setError(null);
    // Reload page to reflect new keys if revalidatePath hasn't taken effect on client fully yet
    window.location.reload();
  };

  return (
    <div className="col-span-1 md:col-span-2 border border-border rounded-xl p-6 bg-[#0a0a0a] shadow-lg relative overflow-hidden flex flex-col">
      <div className="absolute top-0 right-0 p-6 opacity-5 pointer-events-none">
        <Key className="w-32 h-32" />
      </div>
      
      <div className="flex items-center justify-between mb-4 z-10">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-green-400" />
          <h2 className="text-lg font-bold">API Keys</h2>
        </div>
        <button 
          onClick={() => setShowModal(true)}
          className="bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-medium px-4 py-2 rounded-md flex items-center gap-2 transition-colors"
        >
          <Plus className="w-4 h-4" /> Create New Key
        </button>
      </div>
      
      <p className="text-sm text-muted-foreground mb-6 z-10">
        Use these keys to authenticate your server-side requests to the TriAiiag Gateway. Do not expose them in the browser.
      </p>
      
      <div className="flex-1 overflow-auto z-10">
        {keys.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm border border-dashed border-border rounded-lg">
            No API keys found. Create one to get started.
          </div>
        ) : (
          <div className="space-y-3">
            {keys.map((key) => (
              <div key={key.id} className="flex flex-col sm:flex-row sm:items-center justify-between bg-[#161b22] border border-border rounded-md p-3 gap-3">
                <div>
                  <div className="font-medium text-sm flex items-center gap-2">
                    {key.name}
                    {key.revoked && <span className="px-2 py-0.5 rounded text-xs bg-red-500/20 text-red-400 border border-red-500/30">Revoked</span>}
                    {!key.revoked && <span className="px-2 py-0.5 rounded text-xs bg-green-500/20 text-green-400 border border-green-500/30">Active</span>}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    Created: {new Date(key.created_at).toLocaleDateString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <code className="text-sm text-muted-foreground font-mono bg-background px-2 py-1 rounded">
                    {key.prefix}••••••••••••••••••••••••
                  </code>
                  {!key.revoked && (
                    <button 
                      onClick={() => handleRevoke(key.id)}
                      className="p-1.5 hover:bg-red-500/20 text-muted-foreground hover:text-red-400 rounded-md transition-colors"
                      title="Revoke Key"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Overlay */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[#0f1115] border border-border rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-6">
              <h3 className="text-xl font-bold mb-2">
                {newRawSecret ? 'Save your API Key' : 'Create new API Key'}
              </h3>
              
              {error && (
                <div className="bg-red-500/10 border border-red-500/50 text-red-400 text-sm p-3 rounded-md mb-4 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {newRawSecret ? (
                <>
                  <p className="text-sm text-muted-foreground mb-4">
                    Please copy this API key and save it somewhere safe. For security reasons, <strong className="text-foreground">we will not show it to you again</strong>.
                  </p>
                  <div className="flex items-center gap-2 bg-[#161b22] border border-border rounded-md p-2 mb-6">
                    <code className="text-sm text-green-400 font-mono flex-1 px-2 break-all">{newRawSecret}</code>
                    <button 
                      onClick={() => handleCopy(newRawSecret, 'raw_secret')}
                      className="p-2 hover:bg-muted rounded-md transition-colors"
                    >
                      {copied === 'raw_secret' ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4 text-muted-foreground" />}
                    </button>
                  </div>
                  <button 
                    onClick={closeModal}
                    className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium py-2 rounded-md transition-colors"
                  >
                    I have saved my key
                  </button>
                </>
              ) : (
                <form onSubmit={handleGenerate}>
                  <p className="text-sm text-muted-foreground mb-4">
                    Enter a descriptive name for your new API key to help you track its usage.
                  </p>
                  <div className="mb-6">
                    <label htmlFor="keyName" className="block text-sm font-medium mb-1">Key Name</label>
                    <input 
                      id="keyName"
                      type="text" 
                      value={newKeyName}
                      onChange={(e) => setNewKeyName(e.target.value)}
                      placeholder="e.g. Production Billing Server"
                      className="w-full bg-[#161b22] border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                      required
                      maxLength={255}
                      autoFocus
                    />
                  </div>
                  <div className="flex items-center justify-end gap-3">
                    <button 
                      type="button"
                      onClick={() => setShowModal(false)}
                      className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Cancel
                    </button>
                    <button 
                      type="submit"
                      disabled={isGenerating || !newKeyName.trim()}
                      className="bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-medium px-4 py-2 rounded-md disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {isGenerating ? 'Generating...' : 'Generate Key'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
