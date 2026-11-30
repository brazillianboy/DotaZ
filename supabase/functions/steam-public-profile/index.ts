import { createSteamPublicProfileHandler } from './handler.ts'

Deno.serve(createSteamPublicProfileHandler({
  apiKey: Deno.env.get('STEAM_WEB_API_KEY')?.trim() ?? '',
}))
