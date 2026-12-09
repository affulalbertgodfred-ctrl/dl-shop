import { createClient } from
"https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://vwisyttsknckzgbxhige.supabase.co";

const SUPABASE_ANON_KEY = "sb_publishable_miWeZ2Adq6T_qTZkuhrgfA_ViZbj1Cy";

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);