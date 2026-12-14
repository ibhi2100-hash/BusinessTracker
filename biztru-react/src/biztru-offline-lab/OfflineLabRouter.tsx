import { Navigate, Route, Routes } from 'react-router-dom';
import OfflineLabLayout from './components/OfflineLabLayout';
import OverviewPage from './pages/OverviewPage';
import { RuntimePage, DatabasePage, StoragePage, WorkersPage, ServiceWorkerPage, NetworkPage, CachesPage, RequestsPage, EventsPage } from './pages/DetailPages';
export function OfflineLabRouter(){return <Routes><Route element={<OfflineLabLayout/>}><Route index element={<OverviewPage/>}/><Route path="runtime" element={<RuntimePage/>}/><Route path="database" element={<DatabasePage/>}/><Route path="storage" element={<StoragePage/>}/><Route path="workers" element={<WorkersPage/>}/><Route path="service-worker" element={<ServiceWorkerPage/>}/><Route path="network" element={<NetworkPage/>}/><Route path="caches" element={<CachesPage/>}/><Route path="requests" element={<RequestsPage/>}/><Route path="events" element={<EventsPage/>}/><Route path="*" element={<Navigate to="/command/offline-lab" replace/>}/></Route></Routes>;}
export { registerBizTruOfflineDiagnostics } from './register';
