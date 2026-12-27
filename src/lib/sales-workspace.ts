// Client-side behaviour for the Senior Sales workspace (/sales/).
// Kept out of the .astro page so the page stays declarative and this module
// can be type-checked on its own.

export type SalesAccount = {
  accountId: string;
  name: string;
  code: string | null;
  assignmentType: string;
  accountStatus: string | null;
};

function el(tag: string, text?: string, className?: string): HTMLElement {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (className) n.className = className;
  return n;
}

export function initSalesWorkspace(): void {
  const accountsEl = document.getElementById('accounts');
  const statusEl = document.getElementById('status');
  const formEl = document.getElementById('noteForm') as HTMLFormElement | null;
  const accountEl = document.getElementById('accountId');

  if (!accountsEl || !statusEl || !formEl || !accountEl) {
    throw new Error('Senior Sales workspace markup is incomplete.');
  }

  const accountsRoot = accountsEl;
  const status = statusEl;
  const form = formEl;
  const accountSelect = accountEl;

  async function load(): Promise<void> {
    const res = await fetch('/api/sales/accounts');
    if (!res.ok) {
      accountsRoot.replaceChildren(el('p', 'Could not load assigned accounts.', 'text-sm text-red-300'));
      return;
    }
    const body = (await res.json()) as { accounts: SalesAccount[] };
    accountSelect.replaceChildren();

    if (body.accounts.length === 0) {
      accountsRoot.replaceChildren(el('p', 'No assigned accounts yet.', 'text-sm text-ivory-400'));
      return;
    }

    for (const a of body.accounts) {
      const card = el('div', undefined, 'rounded border border-charcoal-600 bg-charcoal-800/60 p-3');
      card.append(el('p', a.name, 'font-medium text-ivory-100'));
      card.append(el('p', `${a.code ?? ''} · ${a.assignmentType} · ${a.accountStatus ?? ''}`, 'text-xs text-ivory-400'));
      accountsRoot.appendChild(card);

      const opt = document.createElement('option');
      opt.value = a.accountId;
      opt.textContent = a.name;
      accountSelect.appendChild(opt);
    }
  }

  form.addEventListener('submit', async (e: SubmitEvent) => {
    e.preventDefault();
    status.textContent = 'Saving…';
    const payload = Object.fromEntries(new FormData(formEl).entries());
    const res = await fetch('/api/sales/accounts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({ error: 'Failed' }))) as { error?: string };
      status.textContent = err.error ?? 'Failed';
      return;
    }
    status.textContent = 'Logged.';
    form.reset();
  });

  void load();
}