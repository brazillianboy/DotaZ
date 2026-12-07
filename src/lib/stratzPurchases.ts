import type { StratzPlayerAnalytics } from '../../supabase/functions/_shared/stratzLaneContract'
import type { LaningPurchase } from '../types/match'
import { ITEM_ID_TO_KEY } from './itemIdCatalog'

export function stratzPurchaseLog(analytics: StratzPlayerAnalytics | null | undefined): LaningPurchase[] | null {
  return analytics?.purchases?.map(({ time, itemId }) => ({
    time, key: ITEM_ID_TO_KEY[itemId] ?? `#${itemId}`,
  })) ?? null
}
