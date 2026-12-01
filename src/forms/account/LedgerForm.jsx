import AccountScreen from "./AccountScreen";

export default function LedgerForm({ onClose }) {
  return <AccountScreen mode="ledger" onClose={onClose} />;
}
