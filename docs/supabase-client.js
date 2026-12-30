const SUPABASE_URL = 'https://vnilbftcocfybofdapfc.supabase.co';
const SUPABASE_KEY = 'sb_publishable_W45nh-xkNgbwcgnjqa-deA_z7Vk1o5p';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: true,
  },
});
