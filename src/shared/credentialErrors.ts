const linuxKeychainHelp = 'Install and unlock GNOME Keyring with libsecret, or KWallet. For local development only, you can put keys in .env.'

export const credentialErrors = {
  unavailable: `No secure keychain was found. ${linuxKeychainHelp}`,
  basicText: `No secure keychain was found. Electron’s basic_text backend is not secure and is disabled. ${linuxKeychainHelp}`,
  saveFailed: 'Credentials could not be saved securely. Check your OS credential store.',
} as const
