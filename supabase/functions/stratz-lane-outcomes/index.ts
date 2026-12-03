import { createStratzLaneOutcomesHandler } from './handler.ts'

Deno.serve(createStratzLaneOutcomesHandler({
  token: Deno.env.get('STRATZ_API_TOKEN'),
  supabaseUrl: Deno.env.get('SUPABASE_URL'),
  publishableKey: Deno.env.get('SUPABASE_ANON_KEY'),
}))
