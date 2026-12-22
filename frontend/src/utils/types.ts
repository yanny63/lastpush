export interface Workout {

}

export type NotificationsState = {
  count: number
  notifications: Map<string, string>
}

export type notificationsProps = {
  notifications: NotificationsState,
  setNotifications: React.Dispatch<React.SetStateAction<NotificationsState>>
}



// add all interfaces and types here