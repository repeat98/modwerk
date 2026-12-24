Fix: a large Octatrack sync that is refused as busy now gets a second try. Before, sending it had already used up the time for one.
Improvement: after an Octatrack base update, a sync sends only the modules that changed, if this browser has seen your set up to date before. It used to send every module again.
Fix: when full-size USB pieces keep breaking off, a sync starts again in smaller ones after about two seconds. Before, it could fail without trying them.
Fix: a sync that fails because the Octatrack was still loading its saved modules now says so, and what to do next.
Fix: after a base update, a paused module no longer stops your other modules from going back on. The site names what it leaves out.
