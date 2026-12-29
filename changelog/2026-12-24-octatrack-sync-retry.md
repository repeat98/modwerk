Fix: a large Octatrack sync that is refused as busy now gets a second try. Before, sending it had already used up the time for one.
Improvement: after an Octatrack base update, a sync sends only the modules that changed, if this browser has seen your set up to date before. It used to send every module again.
Fix: when full-size USB pieces keep breaking off, a sync starts again in smaller ones after about two seconds. Before, it could fail without trying them.
Fix: on bases 0.8.7 to 0.8.10, a sync now sends an effect that a track is running after the other effects, so the Octatrack takes the whole set. If tracks run several, it says which to change first. A sync that meets the Octatrack still loading its saved modules says that too.
Fix: after a base update, a paused module no longer stops your other modules from going back on. The site names what it leaves out.
