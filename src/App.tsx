import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Calendar,
  FileText,
  LayoutDashboard,
  Menu,
  Pill,
  Plus,
  X,
} from 'lucide-react';
import { api, type HealthStats } from './lib/api.ts';
import { AppointmentsView } from './components/AppointmentsView.tsx';
import {
  AddAppointmentModal,
  AddPrescriptionModal,
  LogSymptomModal,
} from './components/Modals.tsx';
import { OverviewView, type NavTab } from './components/OverviewView.tsx';
import { PrescriptionsView } from './components/PrescriptionsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SymptomsView } from './components/SymptomsView.tsx';
import { TelegramInfraView } from './components/TelegramInfraView.tsx';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Resumen', icon: LayoutDashboard },
  { id: 'symptoms', label: 'Bitácora de Síntomas', icon: Activity },
  { id: 'prescriptions', label: 'Recetas y Reposición', icon: Pill },
  { id: 'appointments', label: 'Citas Médicas', icon: Calendar },
  { id: 'reports', label: 'Reportes Clínicos', icon: FileText },
  { id: 'telegram', label: 'Telegram y Servidor', icon: Bot },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [health, setHealth] = useState<HealthStats | null>(null);

  const [showLogSymptom, setShowLogSymptom] = useState(false);
  const [showAddRx, setShowAddRx] = useState(false);
  const [showAddAppt, setShowAddAppt] = useState(false);

  const triggerRefresh = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    void api
      .getHealth()
      .then(setHealth)
      .catch(() => {});
  }, [refreshNonce]);

  const activeLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Resumen';

  function handleSelectTab(tab: NavTab) {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-30 bg-slate-900/35 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col justify-between border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex h-16 items-center justify-between border-b border-slate-200 px-6">
            <button
              type="button"
              onClick={() => handleSelectTab('overview')}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-700 text-xs font-bold text-white">
                HM
              </span>
              <span className="font-display text-base font-bold tracking-tight text-slate-900">
                Historia Médica
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Cerrar navegación"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="space-y-1 p-3" aria-label="Navegación principal">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-teal-700' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500">
          <div className="font-medium text-slate-700">Registro Local SQLite</div>
          <div className="mt-1 font-mono text-[11px] tabular-nums">
            {health
              ? `${health.counts.symptoms} síntomas · ${health.counts.prescriptions} recetas · ${health.rssMb} MB`
              : 'Conectando...'}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-8 border-b border-slate-200 bg-white/95 px-6 backdrop-blur-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegación"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-700 whitespace-nowrap">
                Historia Médica
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowLogSymptom(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Registrar Síntoma
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-6 lg:p-8">
          {activeTab === 'overview' ? (
            <OverviewView
              refreshNonce={refreshNonce}
              onNavigate={setActiveTab}
              onOpenLogSymptom={() => setShowLogSymptom(true)}
            />
          ) : null}

          {activeTab === 'symptoms' ? (
            <SymptomsView
              refreshNonce={refreshNonce}
              onDataChanged={triggerRefresh}
              onOpenLogSymptom={() => setShowLogSymptom(true)}
            />
          ) : null}

          {activeTab === 'prescriptions' ? (
            <PrescriptionsView
              refreshNonce={refreshNonce}
              onDataChanged={triggerRefresh}
              onOpenAddPrescription={() => setShowAddRx(true)}
            />
          ) : null}

          {activeTab === 'appointments' ? (
            <AppointmentsView
              refreshNonce={refreshNonce}
              onDataChanged={triggerRefresh}
              onOpenAddAppointment={() => setShowAddAppt(true)}
            />
          ) : null}

          {activeTab === 'reports' ? <ReportsView refreshNonce={refreshNonce} /> : null}

          {activeTab === 'telegram' ? (
            <TelegramInfraView onDataChanged={triggerRefresh} />
          ) : null}
        </main>
      </div>

      {showLogSymptom ? (
        <LogSymptomModal
          onClose={() => setShowLogSymptom(false)}
          onSaved={triggerRefresh}
        />
      ) : null}

      {showAddRx ? (
        <AddPrescriptionModal
          onClose={() => setShowAddRx(false)}
          onSaved={triggerRefresh}
        />
      ) : null}

      {showAddAppt ? (
        <AddAppointmentModal
          onClose={() => setShowAddAppt(false)}
          onSaved={triggerRefresh}
        />
      ) : null}
    </div>
  );
}
