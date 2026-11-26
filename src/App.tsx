import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import AddListing from './pages/AddListing';
import { NotFound, Privacy, Services, Terms, Turkey } from './pages/Info';
import Landing from './pages/Landing';
import ListingDetail from './pages/ListingDetail';
import Listings from './pages/Listings';
import { PassportPublic, Reminders, TenantPassport } from './pages/ToolsAccount';
import { ContractCheck, LandlordReturn, RentEstimate, ToolsIndex } from './pages/ToolsBasic';

// The admin dashboard is only needed by the team, so it is kept out of the visitors' bundle.
const Admin = lazy(() => import('./pages/Admin'));

export default function App() {
  return (
    <Layout>
      <Suspense fallback={<Spinner className="mx-auto my-20" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/listings" element={<Listings />} />
          <Route path="/listings/:id" element={<ListingDetail />} />
          <Route path="/add" element={<AddListing />} />
          <Route path="/tools" element={<ToolsIndex />} />
          <Route path="/tools/rent-estimate" element={<RentEstimate />} />
          <Route path="/tools/landlord-return" element={<LandlordReturn />} />
          <Route path="/tools/contract-check" element={<ContractCheck />} />
          <Route path="/tools/tenant-passport" element={<TenantPassport />} />
          <Route path="/tools/reminders" element={<Reminders />} />
          <Route path="/passport/:token" element={<PassportPublic />} />
          <Route path="/services" element={<Services />} />
          <Route path="/turkey" element={<Turkey />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
