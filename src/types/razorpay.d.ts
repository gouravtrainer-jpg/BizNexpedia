export {};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on?: (
        event: string,
        handler: (payload: {
          error?: {
            code?: string;
            description?: string;
            reason?: string;
            metadata?: { order_id?: string; payment_id?: string };
          };
        }) => void
      ) => void;
    };
  }
}
