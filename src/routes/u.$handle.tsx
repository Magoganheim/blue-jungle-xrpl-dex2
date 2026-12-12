import { createFileRoute } from "@tanstack/react-router";
import { ProfilePage } from "@/components/dex/profile";

export const Route = createFileRoute("/u/$handle")({
  component: ProfileRoute,
});

function ProfileRoute() {
  const { handle } = Route.useParams();
  return <ProfilePage handle={handle} />;
}
