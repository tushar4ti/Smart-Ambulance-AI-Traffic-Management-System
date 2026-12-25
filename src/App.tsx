import { useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { SimulatorSection } from './components/SimulatorSection';
import { AlgorithmSection } from './components/AlgorithmSection';
import { ThreeTheater } from './components/ThreeTheater';
import { ImpactSection } from './components/ImpactSection';

export default function App() {
  const scrollTo = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return (
    <div className="min-h-screen bg-[#070B11] text-[#F1F5F9]">
      <Navbar onLaunchDemo={() => scrollTo('simulator')} />
      <main>
        <HeroSection
          onOpenSimulator={() => scrollTo('simulator')}
          onJumpTheater={() => scrollTo('theater')}
        />
        <SimulatorSection />
        <AlgorithmSection />
        <ThreeTheater />
        <ImpactSection onReplaySim={() => scrollTo('simulator')} />
      </main>
    </div>
  );
}
