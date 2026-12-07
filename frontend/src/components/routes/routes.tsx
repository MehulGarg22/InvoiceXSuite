import { ClientReports } from '../reports/ClientReports';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../loginAuth/authContext';
import RouteGuard from '../loginAuth/RouteGuard';
import LandingPage from '../landingpage';
import { Workspace, WorkspaceBootstrap } from '../invoices/Workspace';
import { Dashboard } from '../invoices/Dashboard';
import { InvoiceEditor } from '../invoices/Editor';
import { RecoveryRegister } from '../recoveries/RecoveryRegister';
import { CaseRegister } from '../cases/CaseRegister';

export default function InvoiceLedgerRoutes() {
  return <AuthProvider><WorkspaceBootstrap><Routes>
    <Route path="/" element={<LandingPage />} />
    <Route element={<RouteGuard />}><Route element={<Workspace />}>
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/cases" element={<CaseRegister />} />
      <Route path="/recoveries" element={<RecoveryRegister />} />
      <Route path="/reports" element={<ClientReports />} />
      <Route path="/invoices/:invoiceId" element={<InvoiceEditor />} />
    </Route></Route>
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes></WorkspaceBootstrap></AuthProvider>;
}
