const express = require('express');
const router = express.Router();
const voterController = require('../controllers/voterController');
const { verifyAnyAuthToken } = require('../middleware/authMiddleware');

router.get('/elections', verifyAnyAuthToken, voterController.getAllElections);
router.get('/elections/:id', verifyAnyAuthToken, voterController.getElectionById);
router.post('/register-election', verifyAnyAuthToken, voterController.registerForElection);
router.post('/request-vote', verifyAnyAuthToken, voterController.registerForElection);
router.get('/my-requests', verifyAnyAuthToken, voterController.getMyRequests);
router.get('/status', verifyAnyAuthToken, voterController.getVoterStatus);
router.post('/cast-vote', verifyAnyAuthToken, voterController.castVote);
router.get('/results/:id', verifyAnyAuthToken, voterController.getResults);
router.get('/blockchain/verify-block', verifyAnyAuthToken, voterController.verifyLocalBlock);
router.get('/blockchain/blocks/:electionId', verifyAnyAuthToken, voterController.getBlockchainBlocks);

module.exports = router;
