import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import {
  JapaneseSavedView,
  SAVED_TABS
} from "@/components/japanese/saved/japanese-saved-view"

const SearchSchema = z.object({
  tab: z.enum(SAVED_TABS).optional().catch(undefined)
})

export const Route = createFileRoute("/_app/japanese/saved/")({
  validateSearch: SearchSchema,
  component: SavedRoute
})

function SavedRoute() {
  const { tab } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <JapaneseSavedView
      onTabChange={(next) => {
        void navigate({ search: { tab: next }, replace: true })
      }}
      tab={tab}
    />
  )
}
