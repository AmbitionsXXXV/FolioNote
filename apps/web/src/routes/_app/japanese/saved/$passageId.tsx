import { createFileRoute } from "@tanstack/react-router"

import { JapaneseSavedPassage } from "@/components/japanese/saved/japanese-saved-passage"

export const Route = createFileRoute("/_app/japanese/saved/$passageId")({
  component: SavedPassageRoute
})

function SavedPassageRoute() {
  const { passageId } = Route.useParams()
  return <JapaneseSavedPassage key={passageId} passageId={passageId} />
}
