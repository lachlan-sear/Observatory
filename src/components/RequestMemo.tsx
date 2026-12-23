"use client";

import { useState } from "react";

/* "Request a memo": with an email on file it opens a ready-made email; without one it
   copies a one-line request and opens LinkedIn, where it can be pasted into a message. */
export default function RequestMemo({ company, email, linkedin, has }: { company: string; email?: string; linkedin?: string; has: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const line = `Memo request: ${company} (via the Observatory)`;
  const mail = email ? `mailto:${email}?subject=${encodeURIComponent(`Memo request: ${company}`)}&body=${encodeURIComponent(`Hi Lachlan,\n\nCould you send me your memo on ${company}?\n\n`)}` : null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(line); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <div className="req">
      {mail ? (
        <a className="req-btn" href={mail}>Request the memo <span aria-hidden>&rarr;</span></a>
      ) : (
        <button type="button" className="req-btn" aria-expanded={open} onClick={() => { setOpen(true); copy(); }}>
          Request {has ? "the" : "a"} memo <span aria-hidden>&rarr;</span>
        </button>
      )}
      {open && !mail && (
        <div className="req-how" role="status">
          <p>{copied ? "Copied to your clipboard:" : "Send this line:"}</p>
          <p className="req-line">{line}</p>
          {linkedin && <p><a href={linkedin} target="_blank" rel="noreferrer">Message Lachlan on LinkedIn</a> and paste it in.</p>}
        </div>
      )}
    </div>
  );
}
