# Canteen Feedback System (Phase 1)

## MongoDB Atlas
1. Sign up at mongodb.com/atlas, create a project, then a free cluster.
2. Database Access: add a user with a strong password and read/write on `GoogleCanteenFeedback` only.
3. Network Access: add your current IP (not 0.0.0.0/0).
4. Connect > Drivers: copy the connection string and add `/GoogleCanteenFeedback` before the `?`.

## Run (Node 20+)
    cd backend
    cp .env.example .env      # fill in values
    npm install
    npm run create-admin
    npm run dev               # should print "MongoDB connected"

    cd ../frontend            # second terminal
    npm install
    npm run dev               # open http://localhost:5173

Submit a form, then check Atlas > Browse Collections > GoogleCanteenFeedback > feedbacks.

## Admin
Open http://localhost:5173/admin and sign in with the admin you created.

## Not built yet
Python analytics, admin settings, full audit log, Cloudinary.
