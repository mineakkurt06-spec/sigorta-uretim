import { Plus, FileScan } from 'lucide-react';
import { DosyadanOkuPage } from '@/components/DosyadanOkuPage';
import type { Policy, Customer, InsuranceCompany, InsuranceBranch, BankAccount } from '@/lib/types';

type Agency = { id: string; name: string; commission_rate?: number; is_external?: boolean; created_at?: string };

type PoliceEklePageProps = {
  activeTab: 'manual' | 'file';
  onTabChange: (tab: 'manual' | 'file') => void;
  manualForm: React.ReactNode;
  companies: InsuranceCompany[];
  branches: InsuranceBranch[];
  bankAccounts: BankAccount[];
  agencyList: Agency[];
  policies: Policy[];
  customers: Customer[];
  onSaved: () => void;
};

export function PoliceEklePage({ activeTab, onTabChange, manualForm, companies, branches, bankAccounts, agencyList, policies, customers, onSaved }: PoliceEklePageProps) {
  return (
    <div>
      <div className="flex items-center gap-1 mb-5 border-b border-slate-200">
        <button
          type="button"
          onClick={() => onTabChange('manual')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-lg transition ${activeTab === 'manual' ? 'text-teal-700 border-b-2 border-teal-600 bg-teal-50/50' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}
        >
          <Plus size={16} /> Manuel Ekle
        </button>
        <button
          type="button"
          onClick={() => onTabChange('file')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-lg transition ${activeTab === 'file' ? 'text-teal-700 border-b-2 border-teal-600 bg-teal-50/50' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}
        >
          <FileScan size={16} /> Dosyadan Oku
        </button>
      </div>
      {activeTab === 'manual' ? (
        manualForm
      ) : (
        <DosyadanOkuPage
          companies={companies}
          branches={branches}
          bankAccounts={bankAccounts}
          agencyList={agencyList}
          policies={policies}
          customers={customers}
          onSaved={onSaved}
          onGoManual={() => onTabChange('manual')}
        />
      )}
    </div>
  );
}
