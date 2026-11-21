import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/profile")({
  component: ProfilePage,
});

function ProfilePage() {
  return (
    <div className="flex min-h-[calc(100vh-56px)] items-center justify-center text-muted-foreground">
      Login desativado.
    </div>
  );
}
