import { AVAILABLE_MODULES, isModulePaused, PAUSED_MODULE_NOTICES } from '../src/catalog/availability.ts'
import { MODULE_DOCUMENTS_BY_ID } from '../src/catalog/documents.ts'
import { getModuleSource, type FirmwareModule } from '../src/catalog/modules.ts'
import { deviceModulePath, modulePath } from '../src/catalog/module-links.ts'
import { DIGI_DEVICES, DIGI_MODS, digiModuleDocument, type DigiMod } from '../src/devices/digi-mods.ts'
import { DEVICES_BY_ID } from '../src/devices/registry.ts'
import { DT2_BASE_EFFECTS, DT2_BASE_EFFECT_MACHINE, dt2EffectAvailability, dt2EffectControls, dt2EffectPrice, dt2EffectUsage, type Dt2BaseEffect } from '../src/devices/dt2-base-effects.ts'
import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FAQ_MACHINES, faqSections } from '../src/components/faq-content.tsx'
import { RELEASE_STEPS } from '../src/community/developer-guidance.ts'
import { INDEPENDENCE_NOTICE } from '../src/firmware-notices.ts'
import { modulePageGuideHtml } from '../src/catalog/module-page-guides.ts'
import { escapeHtml, link, list, paragraph } from './page-html.ts'
import { deviceMaintainers, deviceNames } from '../src/community/device-support.ts'
import { SUPPORT_DESCRIPTION } from '../src/config/support.ts'
import { NEWS_DESCRIPTION, newsFeed } from '../src/news/news-feed.ts'
import { EXTERNAL_PROJECTS, PROJECT_DESCRIPTION, PROJECT_MACHINES, PROJECT_TITLE, PROJECT_TYPES, filterProjects } from '../src/projects/projects.ts'

/** A machine's library modules with their page paths: the Octatrack's catalogue, or another machine's Elekloader modules. */
export function machineModules(device: string) {
  return device === 'octatrack' ? AVAILABLE_MODULES.map(module => ({ path: modulePath(module.id), name: module.name, description: module.description }))
    : DIGI_MODS.filter(mod => mod.device === device).map(mod => ({ path: deviceModulePath(device, mod.id), name: mod.title, description: mod.summary }))
}
const moduleList = (items: { path: string; name: string; description: string }[], appUrl: URL) => `<ul>${items.map(item => `<li>${link(new URL(item.path, appUrl).href, item.name)}${paragraph(item.description)}</li>`).join('')}</ul>`

export function homeContent(appUrl: URL) {
  return '<h1>Community mods for electronic music hardware</h1>'
    + paragraph('Modwerk is a community workshop for opening up electronic music hardware to mods. Choose modules for the Elektron Octatrack, Digitakt, Digitone and Analog Rytm, check compatibility and build firmware in your browser, or help open up the next instrument. Your original firmware stays on your device.')
    + '<h2>Octatrack modules</h2>' + moduleList(machineModules('octatrack'), appUrl)
    + DIGI_DEVICES.filter(device => DIGI_MODS.some(mod => mod.device === device)).map(device => `<h2>${escapeHtml(DEVICES_BY_ID[device].name)} modules</h2>` + moduleList(machineModules(device), appUrl)).join('')
    + '<h2>Build your own module</h2>' + paragraph('Use the instrument SDK, document your module and submit it for review in the Modwerk library.')
    + paragraph(INDEPENDENCE_NOTICE) + link(new URL('submit/', appUrl).href, 'Start developing')
    + '<h2>Explore the community</h2>' + link(new URL('projects/', appUrl).href, PROJECT_TITLE)
}

/** A machine's library page for crawlers: what the machine gets and every module, each linking to its own page. */
export function machineContent(device: string, description: string, appUrl: URL) {
  return link(appUrl.href, 'Overview') + `<h1>${escapeHtml(DEVICES_BY_ID[device].name)} mods</h1>` + paragraph(description) + paragraph(DEVICES_BY_ID[device].summary)
    + '<h2>Modules</h2>' + moduleList(machineModules(device), appUrl)
    + (device === DT2_BASE_EFFECT_MACHINE && DT2_BASE_EFFECTS.length ? '<h2>Built-in effects</h2>' + moduleList(DT2_BASE_EFFECTS.map(effect => ({ path: deviceModulePath(device, effect.id), name: effect.title, description: effect.summary })), appUrl) : '')
    + link(new URL('faq/', appUrl).href, 'Questions and answers')
}

/** Every machine group's questions with their answers, rendered from the same content the FAQ page shows. */
export function faqContent(appUrl: URL) {
  return link(appUrl.href, 'Module library') + '<h1>Frequently asked questions</h1>'
    + FAQ_MACHINES.map(machine => `<h2>${escapeHtml(machine.label)}</h2>` + faqSections(machine.id).map(section => `<h3>${escapeHtml(section.title)}</h3>`
      + section.questions.map(question => `<h4>${escapeHtml(question.title)}</h4>` + renderToStaticMarkup(createElement(Fragment, null, question.answer))).join('')).join('')).join('')
}

export function projectsContent(appUrl: URL) {
  return link(appUrl.href, 'Module library') + `<h1>${escapeHtml(PROJECT_TITLE)}</h1>` + paragraph(PROJECT_DESCRIPTION)
    + paragraph('These projects cannot be added to a Modwerk configuration. Visit each project for supported models, OS versions, installation instructions and support.')
    + paragraph(`${EXTERNAL_PROJECTS.length} external projects.`)
    + filterProjects('').map(item => `<article><h2>${link(item.repository, item.name)}</h2>${paragraph(item.author + ' · ' + PROJECT_TYPES[item.type])}${paragraph(item.description)}${paragraph(item.machines.map(id => PROJECT_MACHINES[id]).join(' · '))}</article>`).join('')
}

type ModuleContent = { name: string; version: string; machine: string; summary: string; overview: string; highlights: string[]; usage: string[]; controls: { name: string; doc: string }[]; releases: string[]; limitations: string[]; tests: string; source: string; paused?: boolean; pausedNote?: string }
function moduleContent(module: ModuleContent, appUrl: URL) {
  return link(appUrl.href, 'Module library') + `<h1>${escapeHtml(module.name)} for Elektron ${escapeHtml(module.machine)}</h1>`
    + paragraph(module.summary) + paragraph(`Module version ${module.version}. Base firmware: ${module.releases.join(' / ')}.`)
    + (module.paused ? paragraph(module.pausedNote ?? 'Temporarily unavailable. This module cannot currently be selected for a firmware build.') : '')
    + '<h2>About this module</h2>' + paragraph(module.overview) + list(module.highlights)
    + '<h2>How to use it</h2>' + list(module.usage, true)
    + (module.controls.length ? '<h2>Controls</h2><dl>' + module.controls.map(control => `<dt>${escapeHtml(control.name)}</dt><dd>${escapeHtml(control.doc)}</dd>`).join('') + '</dl>' : '')
    + (module.limitations.length ? '<h2>Compatibility notes</h2>' + list(module.limitations) : '')
    + '<h2>Test evidence</h2>' + paragraph(module.tests) + link(module.source, 'Module source and documentation')
}

export function octatrackContent(module: FirmwareModule, appUrl: URL) {
  const document = MODULE_DOCUMENTS_BY_ID[module.id]
  return moduleContent({ ...document.presentation, name: module.name, version: module.version, machine: 'Octatrack', controls: document.controls, releases: [document.compatibility.firmware], limitations: document.compatibility.limitations, tests: document.tests.summary, source: getModuleSource(module), paused: isModulePaused(module.id), pausedNote: PAUSED_MODULE_NOTICES[module.id]?.detail }, appUrl)
    + modulePageGuideHtml(module, document, appUrl)
}

export function digiContent(mod: DigiMod, appUrl: URL) {
  const document = digiModuleDocument(mod)
  return moduleContent({ ...document.presentation, name: mod.title, version: document.version, machine: DEVICES_BY_ID[mod.device].name, controls: document.controls, releases: document.compatibility.releases, limitations: document.compatibility.limitations, tests: document.tests.summary, source: mod.repository }, appUrl)
}

/** A Digitakt II effect built into the base (src/devices/dt2-base-effects.ts) for crawlers: what its page shows. */
export function baseEffectContent(effect: Dt2BaseEffect, appUrl: URL) {
  const price = dt2EffectPrice(effect)
  return link(new URL(DT2_BASE_EFFECT_MACHINE + '/', appUrl).href, 'Digitakt II library')
    + `<h1>${escapeHtml(effect.title)} for Elektron Digitakt II</h1>` + paragraph(effect.summary) + paragraph('By ' + effect.authorName + '.')
    + list(dt2EffectAvailability(effect)) + '<h2>How to use it</h2>' + list(dt2EffectUsage(effect), true)
    + '<h2>Controls</h2><dl>' + dt2EffectControls(effect).map(control => `<dt>${escapeHtml(control.name)} (${escapeHtml(control.label)})</dt><dd>${escapeHtml(control.range + '; starts at ' + control.start)}</dd>`).join('') + '</dl>'
    + '<h2>Sound chip</h2>' + paragraph(price.text + ' (' + price.status.toLowerCase() + ').')
    + link(new URL(modulePath(effect.id), appUrl).href, effect.title + ' on the Octatrack')
}

/** The support page for crawlers:the ways to help and each device's maintainer; Ko-fi links and totals load in the app. */
export function supportContent(appUrl: URL) {
  return link(appUrl.href, 'Module library') + '<h1>Support Modwerk</h1>' + paragraph(SUPPORT_DESCRIPTION)
    + '<h2>Help out</h2>' + list(['Join the Discord to trade ideas, ask questions or help someone get a module running.', 'Share a test or bug report in the forum.', 'Contribute code: the guide covers building a module and submitting your changes for review.'])
    + '<h2>Device maintainers</h2>' + paragraph('Each device has one maintainer who looks after it on Modwerk. Tips go straight to them on Ko-fi.')
    + '<ul>' + deviceMaintainers().map(person => `<li>${escapeHtml(deviceNames(person.devices).join(' · '))}: ${link('https://github.com/' + person.login, '@' + person.login)}</li>`).join('') + '</ul>'
}

/** The News page for crawlers: every base firmware release with its changes; news mails and announcements load in the app. */
export function newsContent(appUrl: URL) {
  return link(appUrl.href, 'Module library') + '<h1>News</h1>' + paragraph(NEWS_DESCRIPTION) + '<h2>Base firmware releases</h2>'
    + newsFeed(null).map(item => item.kind !== 'base' ? '' : `<h3>${escapeHtml([item.machineName, item.release.version, item.release.title].filter(Boolean).join(' '))}</h3>`
      + paragraph(item.day) + list(item.release.changes.map(change => change.area + ': ' + change.detail))).join('')
}

export function developerContent(appUrl: URL) {
  return link(appUrl.href, 'Module library') + '<h1>Start developing</h1>'
    + paragraph('Build a mod for Elektron instruments with the Modwerk SDKs. Paste the setup prompt into Claude Code or Codex: it installs the tools, forks and clones Modwerk and installs the Modwerk skills. Octatrack native builds also need Python 3.12+, Docker and your own OS 1.40C.')
    + '<h2>Build, test, release</h2><ol>' + RELEASE_STEPS.create.map(step => `<li><h3>${escapeHtml(step.title)}</h3>${paragraph(step.summary)}</li>`).join('') + '</ol>'
    + paragraph('Every first release gets a community review before it goes live. Registered authors can then publish verified updates to their own modules. Instruments without a published SDK must be integrated and qualified before module development.')
    + '<h2>Three separate catalogues</h2>' + paragraph('Octabam, Modwerk and Elekloader have separate catalogues. Publishing upstream does not submit your module to Modwerk. An Elekloader listing is optional.')
    + link('https://github.com/repeat98/modwerk/blob/main/docs/DEVELOPER_WORKFLOW.md', 'Developer workflow')
}
