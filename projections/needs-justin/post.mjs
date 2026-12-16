// Posts the Projections comment, or updates the existing one.
//
// The comment is the issue comment whose body starts with the hidden marker
// and whose author is a bot. A fork or Dependabot token that cannot write
// returns 403 or 404; that is logged and skipped.

import { readFileSync } from 'node:fs'
import { MARKER } from './comment.mjs'

export function reportComment(comments) {
  return (
    comments.find(
      (comment) =>
        comment?.user?.type === 'Bot' &&
        typeof comment.body === 'string' &&
        comment.body.startsWith(MARKER),
    ) ?? null
  )
}

export async function publishComment({ body, repo, number, token, fetchImpl = fetch }) {
  if (!token) return skipped('No token is available. Skipping the comment.')
  if (!repo || !number) return skipped('This run has no pull request number. Skipping the comment.')
  const api = `https://api.github.com/repos/${repo}`
  const headers = {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'content-type': 'application/json',
  }
  try {
    let existing = null
    for (let page = 1; page <= 10 && !existing; page += 1) {
      const comments = await github(
        `${api}/issues/${number}/comments?per_page=100&page=${page}`,
        { headers, fetchImpl },
      )
      existing = reportComment(comments)
      if (!Array.isArray(comments) || comments.length < 100) break
    }
    if (existing) {
      const updated = await github(`${api}/issues/comments/${existing.id}`, {
        headers,
        fetchImpl,
        method: 'PATCH',
        body: JSON.stringify({ body }),
      })
      return { action: 'updated', url: updated.html_url }
    }
    const created = await github(`${api}/issues/${number}/comments`, {
      headers,
      fetchImpl,
      method: 'POST',
      body: JSON.stringify({ body }),
    })
    return { action: 'created', url: created.html_url }
  } catch (error) {
    if (error.status === 403 || error.status === 404) {
      return skipped(
        `The token cannot write a pull request comment (${error.status}). Skipping. Fork and Dependabot pull requests do not receive write access.`,
      )
    }
    return skipped(`The comment was not posted (${error.message || error}).`)
  }
}

function skipped(message) {
  return { action: 'skipped', message }
}

async function github(url, { headers, fetchImpl, method = 'GET', body }) {
  const response = await fetchImpl(url, { method, headers, body })
  if (!response.ok) {
    const error = new Error(`GitHub returned ${response.status} for ${method} ${url}`)
    error.status = response.status
    throw error
  }
  return response.json()
}

async function main() {
  const file = process.argv[2]
  if (!file) {
    process.stderr.write('usage: post.mjs <comment.md>\n')
    process.exitCode = 2
    return
  }
  const result = await publishComment({
    body: readFileSync(file, 'utf8'),
    repo: process.env.GITHUB_REPOSITORY,
    number: process.env.PR_NUMBER,
    token: process.env.GH_TOKEN || process.env.GITHUB_TOKEN,
  })
  if (result.action === 'skipped') {
    process.stdout.write(`${result.message}\n`)
    return
  }
  process.stdout.write(`Projections comment ${result.action}: ${result.url}\n`)
}

if (process.argv[1]?.endsWith('post.mjs')) main()
