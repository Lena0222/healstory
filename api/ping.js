import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  try {
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY
    );
    await supabase.from('records').select('id').limit(1);
    res.status(200).json({ ok: true });
  } catch {
    res.status(500).json({ ok: false });
  }
}
