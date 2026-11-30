export interface Bindings { DB:D1Database; ASSETS:Fetcher; GEMINI_API_KEY?:string; GEMINI_MODEL?:string; GEMINI_SCOPE?:string; SMTP_HOST?:string; SMTP_PORT?:string; SMTP_USERNAME?:string; SMTP_PASSWORD?:string; MAIL_FROM_ADDRESS?:string; REMINDER_RECIPIENT_EMAIL?:string }
export type AppEnv={Bindings:Bindings; Variables:{email:string;ownerId:string}}
