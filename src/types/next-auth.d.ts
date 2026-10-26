import 'next-auth'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      name: string
      email: string
      role: 'admin' | 'garcom' | 'entregador' | 'operador'
      image?: string | null
    }
  }

  interface User {
    role: 'admin' | 'garcom' | 'entregador' | 'operador'
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: 'admin' | 'garcom' | 'entregador' | 'operador'
  }
}

