import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes, Link } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { session } from './services/api';
import AppLayout from './layouts/AppLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import RecordList from './pages/RecordList';
import RecordForm from './pages/RecordForm';
import CustomerDetails from './pages/CustomerDetails';
import Inventory from './pages/Inventory';
import StockMovements from './pages/StockMovements';
import WorkOrders from './pages/WorkOrders';
import Transfers from './pages/Transfers';
import CustomerOrders from './pages/CustomerOrders';
import { ChallanList, ChallanCreate, ChallanDetails } from './pages/Challans';
import type { Role } from './types';
import './styles.css';
function Protected() { const { user } = useAuth(); return user && session.token() ? <Outlet/> : <Navigate to="/login" replace/>; }
function Permission({ role }: { role: Role }) { const { can } = useAuth(); return can(role) ? <Outlet/> : <div className="panel p-8"><h1>Access restricted</h1><p className="muted">You do not have permission to access this operation.</p><Link className="text-link" to="/dashboard">Return to dashboard</Link></div>; }
function OperationsReader() { const { user } = useAuth(); return user?.role !== 'Accounts' ? <Outlet/> : <div className="panel p-8"><h1>Access restricted</h1><p>You do not have permission to view this page.</p><Link className="text-link" to="/stock-movements">Open legacy movement ledger</Link></div>; }
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter><AuthProvider><Routes><Route path="/login" element={<Login/>}/><Route element={<Protected/>}><Route element={<AppLayout/>}><Route index element={<Navigate to="/dashboard" replace/>}/><Route path="dashboard" element={<Dashboard/>}/><Route path="customers" element={<RecordList key="customers" kind="customers"/>}/><Route path="customers/:id" element={<CustomerDetails/>}/><Route element={<Permission role="Sales"/>}><Route path="customers/new" element={<RecordForm key="customer-new" kind="customers"/>}/><Route path="customers/:id/edit" element={<RecordForm kind="customers"/>}/><Route path="challans/new" element={<ChallanCreate/>}/></Route><Route path="products" element={<RecordList key="products" kind="products"/>}/><Route element={<Permission role="Warehouse"/>}><Route path="products/new" element={<RecordForm key="product-new" kind="products"/>}/><Route path="products/:id/edit" element={<RecordForm kind="products"/>}/></Route><Route element={<OperationsReader/>}><Route path="inventory" element={<Inventory/>}/></Route><Route element={<Permission role="Operations"/>}><Route path="work-orders" element={<WorkOrders/>}/><Route path="transfers" element={<Transfers/>}/></Route><Route element={<Permission role="Sales"/>}><Route path="orders" element={<CustomerOrders/>}/></Route><Route path="stock-movements" element={<StockMovements/>}/><Route path="challans" element={<ChallanList/>}/><Route path="challans/:id" element={<ChallanDetails/>}/><Route path="*" element={<div className="panel p-8"><h1>Page not found</h1><Link className="text-link" to="/dashboard">Return to dashboard</Link></div>}/></Route></Route></Routes></AuthProvider></BrowserRouter></React.StrictMode>);
