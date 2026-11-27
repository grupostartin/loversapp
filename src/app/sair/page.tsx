import { logout } from "../entrar/actions";

export const metadata = { title: "Sair" };

export default function LogoutPage() {
  return (
    <div className="card narrow">
      <h1>Sair da conta?</h1>
      <form action={logout}>
        <button className="btn block">Sair</button>
      </form>
    </div>
  );
}
