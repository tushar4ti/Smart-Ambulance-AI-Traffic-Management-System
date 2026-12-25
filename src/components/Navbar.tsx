interface NavbarProps {
  onLaunchDemo: () => void;
}

export function Navbar({ onLaunchDemo }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-400/12 bg-[#070B11]/96">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-8 px-6">
        <a
          href="#top"
          className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          SA-ATMS Dhaka
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400"
        >
          <a
            href="#simulator"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Simulator
          </a>
          <a
            href="#algorithm"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Algorithm
          </a>
          <a
            href="#theater"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            3D Theater
          </a>
          <a
            href="#impact"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Impact
          </a>
        </nav>

        <button
          type="button"
          onClick={onLaunchDemo}
          className="px-4 py-2 text-xs font-semibold tracking-wide text-[#041016] bg-[#06B6D4] rounded-md hover:bg-[#22D3EE] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#06B6D4] cursor-pointer"
        >
          Launch Demo
        </button>
      </div>
    </header>
  );
}
