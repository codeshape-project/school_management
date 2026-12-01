import AccountScreen from "./AccountScreen";

export default function ExpenseForm({ onClose }) {
  return <AccountScreen mode="expense" onClose={onClose} />;
}
