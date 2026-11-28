const { win32 } = require('node:path')

const products = new Map([
  ['code.exe', 'Visual Studio Code'],
  ['code - insiders.exe', 'Visual Studio Code - Insiders'],
])

function workspaceInTitle(title, product) {
  const suffix = ' - ' + product
  if (!title.endsWith(suffix)) return { workspace: null, uncertain: title !== product }

  const parts = title.slice(0, -suffix.length).split(' - ')
  // An editor-like first component avoids reading a profile name as a workspace
  // when the title contains a workspace and profile but no active editor.
  if (parts.length === 2 && /^(?:● .+|.*\.[^ .\\/:]+)$/u.test(parts[0]) && parts[1].trim()) {
    return { workspace: parts[1], uncertain: false }
  }
  if (parts.length === 1 && parts[0].trim()) {
    // With one component, VS Code can be showing just a file or just a workspace.
    return { workspace: null, possibleWorkspace: parts[0], uncertain: false }
  }
  return { workspace: null, uncertain: true }
}

function workspaceProduct(path) {
  return products.get(win32.basename(path).toLowerCase())
}

function matchWorkspace(title, product, rows) {
  const { workspace } = workspaceInTitle(title, product)
  if (!workspace) return { reason: 'confirmation-required' }

  const matches = []
  let uncertain = false
  for (const row of rows) {
    const [handle, owner, encodedTitle] = row.split('\t')
    if (!/^-?\d+$/.test(handle) || !/^\d+:\d+$/.test(owner) || !encodedTitle) {
      uncertain = true
      continue
    }
    const info = workspaceInTitle(Buffer.from(encodedTitle, 'base64').toString('utf8'), product)
    if (info.workspace === workspace) {
      matches.push({ handle, owner })
    } else if (info.uncertain || info.possibleWorkspace === workspace) {
      uncertain = true
    }
  }

  if (matches.length > 1) return { reason: 'ambiguous' }
  if (uncertain) return { reason: 'confirmation-required' }
  return matches[0] ?? { reason: 'waiting' }
}

module.exports = { matchWorkspace, workspaceInTitle, workspaceProduct }
