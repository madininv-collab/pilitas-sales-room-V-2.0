/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CONCIERGE_API_URL?: string;
  readonly VITE_STATIC_HOSTING?: string;
  readonly VITE_INVENTORY_SPREADSHEET_ID?: string;
  readonly VITE_SALES_ASSISTANT_API_URL?: string;
}
