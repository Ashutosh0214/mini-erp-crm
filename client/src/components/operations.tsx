import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Badge, ErrorBox, Loading } from './ui';
export function Workflow() {
  const { can, user } = useAuth();
  return <nav className="workflow-steps" aria-label="Case Study 2 workflow"><Link to="/inventory">1. Inventory</Link>{can('Operations') && <><span>→</span><Link to="/work-orders">2. Work orders / shortage</Link><span>→</span><Link to="/transfers">3. Transfers</Link></>}{can('Sales') && <><span>→</span><Link to="/orders">4. Customer reservation</Link></>}{user?.role === 'Sales' && <span>Reserve available stock by location and batch</span>}</nav>;
}
export function Status({ value }: { value: string }) { return <Badge value={value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}/>; }
export function ResourceState({ resource }: { resource: { loading: boolean; error: string; reload: () => void } }) { return <><ErrorBox message={resource.error}/>{resource.error && <button className="btn secondary small" onClick={resource.reload}>Retry</button>}{resource.loading && <Loading/>}</>; }
export function Quantities({ physical, reserved, available }: { physical: number; reserved: number; available: number }) { return <div className="quantity-cards">{[['Physical', physical], ['Reserved', reserved], ['Available', available]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{Number(value).toLocaleString()}</strong></div>)}</div>; }
export function RecordNumber({ value }: { value: string }) { return <span className="record-number" title={value}>{value}</span>; }
