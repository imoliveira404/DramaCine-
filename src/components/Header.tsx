import { Link } from "@tanstack/react-router";

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
        <Link to="/" className="font-display text-xl font-bold text-primary">
          DramaCine+
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <Link to="/" className="px-2 py-1 hover:text-primary">
            Início
          </Link>
          <Link to="/search" search={{ q: "" }} className="px-2 py-1 hover:text-primary">
            Buscar
          </Link>
        </nav>
      </div>
    </header>
  );
}
