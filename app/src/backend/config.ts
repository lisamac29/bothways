// The live Supabase project (Sydney, ap-southeast-2). The publishable key is
// meant to ship inside the app: row-level security on the database decides
// what each person can read or write. Never put the service_role key here.
export const SUPABASE_URL = 'https://pcuxfrosfaljaykngjkt.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_9K-194tj4G43QvBau6qhyA_J3R9x89o';

// Where the web version is hosted (GitHub Pages). Invite links point here, so a
// partner can open one on any phone or computer, with or without the app.
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || 'https://lisamac29.github.io/bothways').replace(/\/$/, '');
