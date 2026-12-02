import { createStratzHealthHandler } from './handler.ts'

Deno.serve(createStratzHealthHandler({
  token: Deno.env.get('STRATZ_API_TOKEN'),
  ownerUserId: Deno.env.get('STRATZ_DIAGNOSTIC_OWNER_USER_ID'),
  supabaseUrl: Deno.env.get('SUPABASE_URL'),
  publishableKey: Deno.env.get('SUPABASE_ANON_KEY'),
  unparsedSampleMatchId: Deno.env.get('STRATZ_DIAGNOSTIC_UNPARSED_MATCH_ID'),
}))
