import { LogoutForm } from "./LogoutForm";

export const metadata = { title: "Sair" };

export default function LogoutPage() {
  return (
    <div className="card narrow">
      <h1>Sair da conta?</h1>
      <LogoutForm />
    </div>
  );
}
