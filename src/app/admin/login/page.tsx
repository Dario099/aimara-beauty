'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';

export default function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function entrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCargando(true);
    setError('');

    const sb = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    const { error: authError } = await sb.auth.signInWithPassword({ email, password });
    setError(`Error: ${authError.message}`);
    setCargando(false);
    if (authError) {
      setError('Correo o contraseña incorrectos');
      return;
    }
    router.replace('/admin/pedidos');
    router.refresh();
  }

  const campo =
    'w-full rounded-full border border-[#B89274] bg-white px-4 py-2 text-sm text-[#96644B] outline-none focus:border-[#96644B]';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5EFE8] p-6 font-sans text-[#96644B]">
      <form onSubmit={entrar} className="w-full max-w-sm space-y-4 rounded-3xl bg-[#EAE0D5] p-8">
        <h1 className="text-center font-serif text-3xl">AIMARA · Admin</h1>
        <input
          type="email"
          required
          placeholder="Correo"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={campo}
        />
        <input
          type="password"
          required
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={campo}
        />
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={cargando}
          className="w-full rounded-full bg-[#96644B] py-2 text-sm text-white hover:bg-[#B89274] disabled:opacity-50"
        >
          {cargando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
