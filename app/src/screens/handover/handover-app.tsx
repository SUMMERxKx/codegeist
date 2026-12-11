import { Route, Router } from '@forge/react/router'
import React from 'react'
import { Home } from './home'
import { PlanView } from './plan-view'

export const HandoverApp = () => (
  <Router fallback={<Home />}>
    <Route path="/">
      <Home />
    </Route>
    <Route path="/handover/:handoverId">
      <PlanView />
    </Route>
  </Router>
)
