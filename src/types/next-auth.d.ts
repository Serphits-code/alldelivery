import 'next-auth'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      name: string
      email: string
      role: 'admin' | 'garcom' | 'entregador'
      image?: string | null
    }
  }

  interface User {
    role: 'admin' | 'garcom' | 'entregador'
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: 'admin' | 'garcom' | 'entregador'
  }
}
