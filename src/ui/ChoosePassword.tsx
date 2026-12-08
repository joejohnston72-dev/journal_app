import { useState } from 'react';
import { choosePassword, useSyncState } from '../sync/controller';

/**
 * Opened from the "choose a password" email (it opens in Safari). One field,
 * then a plain note to go back to the Home Screen app and sign in there.
 */
export function ChoosePassword() {
  const s = useSyncState();
  const [pw, setPw] = useState('');
  const [done, setDone] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!s.recovery && !done) return null;
  return (
    <div className="editor" role="dialog" aria-label="Choose your password">
      <div className="editor-scroll">
        <div className="editor-inner">
          {done ? (
            <>
              <h2>Password saved</h2>
              <p>Now open Daybook from your Home Screen and sign in under Settings → Your account with your email and this password.</p>
              <button className="btn" onClick={() => setDone(false)}>
                Close
              </button>
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMsg(null);
                try {
                  await choosePassword(pw);
                  setDone(true);
                } catch (err) {
                  setMsg(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              <h2>Choose your password</h2>
              <p className="muted small">At least 8 characters. Your iPhone can suggest and remember one.</p>
              <input className="field" type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} required />
              <button className="btn btn-primary">Save password</button>
              {msg && <p className="marker small">{msg}</p>}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
