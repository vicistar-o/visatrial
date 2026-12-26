export interface PaystackTransactionCallbackResponse {
  reference?: string;
  trxref?: string;
  status?: string;
  message?: string;
}

export interface PaystackV2Callbacks {
  onSuccess?: (response: PaystackTransactionCallbackResponse) => void;
  onCancel?: () => void;
  onClose?: () => void;
  onError?: (error: unknown) => void;
}

export interface PaystackPopInstance {
  resumeTransaction: (accessCode: string, callbacks?: PaystackV2Callbacks) => unknown;
}

export interface PaystackPopConstructor {
  new (): PaystackPopInstance;
  setup?: (config: {
    key: string;
    email: string;
    amount: number;
    currency: string;
    ref: string;
    callback: (response: { reference: string }) => void;
    onClose: () => void;
  }) => { openIframe: () => void };
}

declare global {
  interface Window {
    PaystackPop?: PaystackPopConstructor;
  }
}

const PAYSTACK_V2_SRC = 'https://js.paystack.co/v2/inline.js';

export function isPaystackV2Available(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.PaystackPop !== 'function') return false;
  return typeof window.PaystackPop.prototype?.resumeTransaction === 'function';
}

export async function ensurePaystackV2Loaded(timeoutMs = 4500): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (isPaystackV2Available()) return true;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    let timer = 0;
    let poller = 0;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.clearInterval(poller);
      resolve(ok);
    };

    timer = window.setTimeout(() => {
      finish(isPaystackV2Available());
    }, timeoutMs);

    poller = window.setInterval(() => {
      if (isPaystackV2Available()) {
        finish(true);
      }
    }, 100);

    let script = document.querySelector<HTMLScriptElement>(
      `script[src="${PAYSTACK_V2_SRC}"]`,
    );

    if (!script) {
      script = document.createElement('script');
      script.src = PAYSTACK_V2_SRC;
      script.async = true;
      document.head.appendChild(script);
    }

    script.addEventListener(
      'load',
      () => {
        finish(isPaystackV2Available());
      },
      { once: true },
    );
    script.addEventListener(
      'error',
      () => {
        finish(false);
      },
      { once: true },
    );
  });
}

export async function launchPaystackCheckout(params: {
  accessCode?: string | null;
  checkoutUrl?: string | null;
  reference: string;
  onSuccess: (reference: string) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}): Promise<'inline' | 'redirect'> {
  document.documentElement.setAttribute('data-checkout-open', 'true');

  if (params.accessCode) {
    const ready = await ensurePaystackV2Loaded();
    if (ready && typeof window.PaystackPop === 'function') {
      let cancelFired = false;
      const fireCancelOnce = () => {
        if (cancelFired) return;
        cancelFired = true;
        document.documentElement.removeAttribute('data-checkout-open');
        params.onCancel();
      };

      try {
        const popup = new window.PaystackPop();
        popup.resumeTransaction(params.accessCode, {
          onSuccess: (response) => {
            document.documentElement.removeAttribute('data-checkout-open');
            params.onSuccess(response.reference || response.trxref || params.reference);
          },
          onCancel: fireCancelOnce,
          onClose: fireCancelOnce,
          onError: (err) => {
            document.documentElement.removeAttribute('data-checkout-open');
            if (params.checkoutUrl) {
              document.documentElement.setAttribute('data-checkout-open', 'true');
              window.location.href = params.checkoutUrl;
              return;
            }
            const msg =
              err instanceof Error ? err.message : 'Unable to open Paystack checkout.';
            params.onError(msg);
          },
        });
        return 'inline';
      } catch {
        // Fall through to hosted redirect URL if inline popup fails to initialize.
      }
    }
  }

  if (params.checkoutUrl) {
    window.location.href = params.checkoutUrl;
    return 'redirect';
  }

  document.documentElement.removeAttribute('data-checkout-open');
  throw new Error('Unable to launch Paystack checkout right now. Please try again.');
}
